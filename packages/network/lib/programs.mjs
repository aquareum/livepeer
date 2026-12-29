// The programs that run jobs and pay for them, built from the commits in release.config.json for the machine this runs on.
// Nothing of theirs is in this repository. What is built stays here: see README.md before giving it to anyone.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const PACKAGE = path.join(ROOT, "packages/network");
/** The change our discovery image makes as well (deploy/images/discovery/Dockerfile says why). */
const DISCOVERY_PATCH = path.join(ROOT, "deploy/images/discovery/max-body.patch");

/** With the line endings it was written with, which git changes when it checks this repository out on Windows. */
const patch = () => readFileSync(DISCOVERY_PATCH, "utf8").replaceAll("\r\n", "\n");

const windows = process.platform === "win32";
const exe = windows ? ".exe" : "";

export const programsFolder = () => process.env.LIVEPEER_NETWORK_PROGRAMS || path.join(PACKAGE, "out", `${process.platform}-${process.arch}`);

export const programsIn = (folder) => ({
  engine: path.join(folder, "engine", windows ? "Scripts" : "bin", `lpb${exe}`),
  discovery: path.join(folder, `livepeer-discovery${exe}`),
  clearinghouse: path.join(folder, `clearinghouse${exe}`),
  signer: path.join(folder, `livepeer-signer${exe}`),
  chain: path.join(folder, `livepeer-chain${exe}`),
});

/** Each repository and commit. One named without an owner is the organisation's own. */
export function pins(release = JSON.parse(readFileSync(path.join(ROOT, "release.config.json"), "utf8"))) {
  const pin = ({ repo, ref }) => ({ repo: repo.includes("/") ? repo : `${release.org}/${repo}`, ref });
  return { engine: pin(release.engine), clearinghouse: pin(release.provider), node: pin(release.signer) };
}

function run(command, args, { cwd, env, input } = {}) {
  const done = spawnSync(command, args, { cwd, input, env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 64 << 20 });
  if (done.error?.code === "ENOENT") throw new Error(`${command} isn't installed. Building needs git, Go, a C compiler and uv (packages/network/README.md)`);
  if (done.status !== 0) throw new Error(`${command} ${args[0]} failed:\n${(done.stderr || done.error?.message || "").trim().split("\n").slice(-15).join("\n")}`);
  return done.stdout;
}

/** A clean copy of one repository at its pin, fetched once. */
function source({ repo, ref }, name) {
  const folder = path.join(PACKAGE, "out", "source", `${name}-${ref.slice(0, 12)}`);
  if (!existsSync(folder)) {
    mkdirSync(folder, { recursive: true });
    try {
      run("git", ["init", "--quiet"], { cwd: folder });
      // The patch and the engine's version both need the files as they were committed, on Windows too.
      run("git", ["config", "core.autocrlf", "false"], { cwd: folder });
      run("git", ["fetch", "--quiet", "--depth", "1", `https://github.com/${repo}.git`, ref], { cwd: folder });
      run("git", ["checkout", "--quiet", "FETCH_HEAD"], { cwd: folder });
    } catch (error) {
      rmSync(folder, { recursive: true, force: true });
      throw error;
    }
  }
  run("git", ["checkout", "--quiet", "--force", ref], { cwd: folder });
  return folder;
}

/** What a build is made of. A build of anything else is made again. */
const madeOf = () => JSON.stringify({ ...pins(), patch: patch() });
const builtFile = (folder) => path.join(folder, "built.json");

export const isBuilt = (folder = programsFolder()) => existsSync(builtFile(folder)) && readFileSync(builtFile(folder), "utf8") === madeOf() && Object.values(programsIn(folder)).every((file) => existsSync(file));

/** Builds all of them. `say` is told what is being built. */
export function build({ folder = programsFolder(), say = () => {} } = {}) {
  const { engine, clearinghouse, node } = pins();
  const programs = programsIn(folder);
  mkdirSync(folder, { recursive: true });
  rmSync(builtFile(folder), { force: true });

  // The settings livepeer/node's own docker/Dockerfile builds with.
  const go = { GOTOOLCHAIN: "local", GOENV: "off", GOWORK: "off", GOFLAGS: "-mod=readonly" };
  const nodeSource = source(node, "node");
  const version = readFileSync(path.join(nodeSource, "VERSION"), "utf8").trim();
  const goBuild = (output, command, suffix = "") =>
    run("go", ["build", "-trimpath", "-buildvcs=false", "-ldflags", `-s -w -buildid= -X github.com/livepeer/node/cmd/version.Version=v${version}${suffix}`, "-o", output, `./cmd/${command}`], { cwd: nodeSource, env: { ...go, CGO_ENABLED: "0" } });
  say("signer");
  goBuild(programs.signer, "livepeer-signer");
  goBuild(programs.chain, "livepeer-chain");
  say("discovery");
  run("git", ["apply", "-"], { cwd: nodeSource, input: patch() });
  goBuild(programs.discovery, "livepeer-discovery", "-maxbody");

  // SQLite is C, so this one needs a C compiler and is built on the kind of machine it runs on.
  say("clearinghouse");
  const clearinghouseSource = source(clearinghouse, "clearinghouse");
  run("go", ["build", "-trimpath", "-buildvcs=false", "-tags", "sqlite_omit_load_extension", "-ldflags", "-s -w -buildid=", "-o", programs.clearinghouse, "./cmd/clearinghouse"], { cwd: clearinghouseSource, env: { ...go, CGO_ENABLED: "1" } });

  // From the engine's own lock file, in an environment of its own.
  say("engine");
  run("uv", ["sync", "--quiet", "--frozen", "--no-dev", "--no-editable", "--extra", "server", "--extra", "mcp"], { cwd: source(engine, "engine"), env: { UV_PROJECT_ENVIRONMENT: path.join(folder, "engine"), UV_PYTHON: "3.12" } });

  writeFileSync(builtFile(folder), madeOf());
  return programs;
}
