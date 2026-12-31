/**
 * Everything an instance on the bundle keeps, in one locked file: `livepeer backup` and `livepeer move` write it, and
 * `livepeer restore` opens it where nothing is set up yet (deploy/README.md, "Back up, or move to a server").
 *
 * The databases travel as SQL and not as Postgres' own files, which don't open reliably on another kind of processor: a Mac
 * and a rented server are usually two kinds. The other volumes are SQLite and plain files, and travel as they are.
 */
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, closeSync, copyFileSync, createReadStream, createWriteStream, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";

import { open, seal } from "./locked-file.mjs";

/** The image that reads and writes the volumes: the bundle's own Postgres image, which is there already. */
const TOOLS = "postgres:17-alpine";
/** The volumes that travel as files. `db-data` travels as SQL, and nothing is kept in `app-data` any more. */
const VOLUMES = ["storage-data", "engine-data", "paid-state"];
/** What is beside the instance's config, and beside the network's credentials. */
const OWN_FILES = [".env", ".env.card-payments", ".env.clearinghouse-admin", "instance.config.json"];
const NETWORK_ENV = "network.env";
/** Left where an instance was moved from. While it is there, nothing here starts. */
export const MOVED = ".moved";

const DATABASE = /^[a-z][a-z0-9_]*$/;

/** Runs a program between streams. Throws with the last thing it said. */
async function stream(command, args, { from, into } = {}) {
  const child = spawn(command, args, { stdio: [from ? "pipe" : "ignore", into ? "pipe" : "ignore", "pipe"] });
  let said = "";
  child.stderr.on("data", (chunk) => (said = `${said}${chunk}`.slice(-4000)));
  const ended = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(said.trim().split("\n").at(-1) || `${command} stopped`))));
  });
  const moved = [...(from ? [pipeline(...from, child.stdin)] : []), ...(into ? [pipeline(child.stdout, ...into)] : [])];
  const results = await Promise.allSettled([...moved, ended]);
  // A file that doesn't open also breaks the program reading it, whose complaint says less.
  const failed = results.filter((result) => result.status === "rejected").map((result) => result.reason);
  if (failed.length > 0) throw failed.find((error) => error.code !== "EPIPE" && error.code !== "ERR_STREAM_PREMATURE_CLOSE") ?? failed[0];
}

const mount = (source, target, readonly) => ["--mount", `type=${path.isAbsolute(source) ? "bind" : "volume"},source=${source},target=${target}${readonly ? ",readonly" : ""}`];
const toolbox = (mounts, args, { stdin = false } = {}) => ["run", "--rm", ...(stdin ? ["-i"] : []), "--network", "none", "--security-opt", "no-new-privileges:true", ...mounts, "--entrypoint", "tar", TOOLS, ...args];

function volumeExists(name) {
  return spawnSync("docker", ["volume", "inspect", name], { stdio: "ignore" }).status === 0;
}

/** What Docker calls the bundle's volumes, by the name Compose has for each, and Compose's name for the project. */
function volumeNames(compose) {
  const asked = compose(["config", "--format", "json"]);
  if (asked.status !== 0) throw new Error(asked.stderr?.trim().split("\n").at(-1) || "Compose couldn't read the bundle's settings");
  const { name: project, volumes } = JSON.parse(asked.stdout);
  return { project, names: Object.fromEntries(Object.entries(volumes).map(([key, { name }]) => [key, name])) };
}

function must(result, about) {
  if (result.status !== 0) throw new Error(`${about}${result.stderr?.trim() ? `: ${result.stderr.trim().split("\n").at(-1)}` : ""}`);
  return result.stdout ?? "";
}

const psql = (database, extra = []) => ["exec", "-T", "db", "psql", "-U", "livepeer", "-d", database, "-v", "ON_ERROR_STOP=1", "-q", ...extra];

/**
 * Writes the locked file. The instance is stopped while it is copied, so that no job, payment or upload is half in it, and
 * started again unless it is being moved. `composeStream` gives the arguments Compose is run with, for a dump of any size.
 */
export async function pack({ kind, dir, networkDir, file, password, compose, composeArgs, version, say }) {
  const { names } = volumeNames(compose);
  const running = must(compose(["ps", "--services"]), "Docker couldn't say what is running").split("\n").filter(Boolean);
  const staging = mkdtempSync(path.join(dir, ".livepeer-pack-"));
  const partial = `${file}.partial`;
  let stopped = false;
  let done = false;
  // Ctrl-C reaches what is running here too, which then fails, and the instance is started again below.
  const interrupted = () => {};
  process.on("SIGINT", interrupted);
  try {
    say("Stopping it while it is copied...");
    stopped = true;
    const others = running.filter((service) => service !== "db");
    if (others.length > 0) must(compose(["stop", ...others]), "it couldn't be stopped");
    must(compose(["up", "-d", "--wait", "db"]), "its database couldn't be started");

    mkdirSync(path.join(staging, "own"));
    mkdirSync(path.join(staging, "network", "secrets"), { recursive: true });
    mkdirSync(path.join(staging, "databases"));
    for (const name of OWN_FILES) if (existsSync(path.join(dir, name))) copyFileSync(path.join(dir, name), path.join(staging, "own", name));
    if (existsSync(path.join(networkDir, NETWORK_ENV))) copyFileSync(path.join(networkDir, NETWORK_ENV), path.join(staging, "network", NETWORK_ENV));
    const secrets = path.join(networkDir, "secrets");
    if (existsSync(secrets)) for (const name of readdirSync(secrets)) if (lstatSync(path.join(secrets, name)).isFile()) copyFileSync(path.join(secrets, name), path.join(staging, "network", "secrets", name));

    const databases = must(compose(psql("livepeer", ["-At", "-c", "select datname from pg_database where not datistemplate and datname <> 'postgres' order by 1"])), "its database couldn't be read").split("\n").filter(Boolean);
    for (const database of databases) {
      if (!DATABASE.test(database)) throw new Error(`there is a database called "${database}", which isn't one of Livepeer's`);
      const out = openSync(path.join(staging, "databases", `${database}.sql`), "w", 0o600);
      try {
        const dumped = spawnSync("docker", composeArgs(["exec", "-T", "db", "pg_dump", "-U", "livepeer", "--no-owner", "-d", database]), { cwd: dir, stdio: ["ignore", out, "pipe"], encoding: "utf8", env: { ...process.env, INSTANCE_DIR: dir } });
        must(dumped, `the database "${database}" couldn't be copied`);
      } finally {
        closeSync(out);
      }
    }
    must(compose(["stop", "db"]), "its database couldn't be stopped");

    const volumes = VOLUMES.filter((name) => names[name] && volumeExists(names[name]));
    const manifest = { format: 1, kind, made: new Date().toISOString(), ...version, databases, volumes, wallet: existsSync(path.join(secrets, "keystore.json")) };
    writeFileSync(path.join(staging, "manifest.json"), JSON.stringify(manifest, null, 2));

    say("Copying and locking everything...");
    const mounts = [...mount(staging, "/pack/host", true), ...volumes.flatMap((name) => mount(names[name], `/pack/volumes/${name}`, true))];
    await stream("docker", toolbox(mounts, ["-C", "/pack", "-cf", "-", "host", ...volumes.map((name) => `volumes/${name}`)]), { into: [seal(password), createWriteStream(partial, { mode: 0o600, flags: "wx" })] });
    // Read back before anyone relies on it.
    await pipeline(createReadStream(partial), open(password), async (source) => { for await (const _ of source); });
    renameSync(partial, file);
    done = true;

    if (kind === "move") {
      writeFileSync(path.join(dir, MOVED), `${JSON.stringify({ at: manifest.made, file })}\n`);
      must(compose(["down"]), `everything is in ${file}, but this copy couldn't be taken down`);
      stopped = false;
    }
    return { file, bytes: statSync(file).size, manifest };
  } finally {
    rmSync(staging, { recursive: true, force: true });
    if (!done) rmSync(partial, { force: true });
    if (stopped && running.length > 0 && !(done && kind === "move")) {
      say("Starting it again...");
      // One that Ctrl-C left half stopped would be taken for running, so all of them stop first.
      if (!done) compose(["stop"]);
      const start = () => compose(["up", "-d", "--no-build", ...running]).status === 0;
      // Twice, because a Ctrl-C while it starts stops that as well.
      if (!start() && !start()) say("It couldn't be started again. Run: ./livepeer setup");
    }
    process.off("SIGINT", interrupted);
  }
}

/** Reads the file from start to end, so a wrong password or a bad copy is found before anything is written, and keeps what isn't a volume. */
export async function unlock({ file, password, dir }) {
  const staging = mkdtempSync(path.join(dir, ".livepeer-pack-"));
  try {
    await stream("tar", ["-C", staging, "-xf", "-", "host"], { from: [createReadStream(file), open(password)] });
    const manifest = JSON.parse(readFileSync(path.join(staging, "host/manifest.json"), "utf8"));
    if (manifest.format !== 1) throw new Error("this file was made by a newer version. Run git pull, then this again");
    return { staging: path.join(staging, "host"), manifest, discard: () => rmSync(staging, { recursive: true, force: true }) };
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}

/** What is already set up here, or null. A restore never writes over an instance. */
export function alreadyHere({ dir, networkDir }) {
  return [...OWN_FILES.map((name) => path.join(dir, name)), path.join(networkDir, NETWORK_ENV), path.join(networkDir, "secrets")].find((entry) => existsSync(entry)) ?? null;
}

/** Changes the start of an address, and leaves any other alone. */
const moveAddress = (address, from, to) => (from && address?.startsWith(from) ? `${to}${address.slice(from.length)}` : address);

/**
 * The instance's config and the .env values that name its address, for a new one. Its sign-in, when it is the bundle's own,
 * is at the same domain. Answers with the values to write, and what Keycloak has to be told.
 */
export function atNewAddress({ config, env, domain }) {
  if (!domain || config.domain === domain) return { config, values: {}, signIn: null };
  const app = `https://${domain}`;
  const next = { ...config, domain };
  if (!env.IDENTITY_URL) return { config: next, values: {}, signIn: null };
  const identity = `${app}/identity`;
  if (config.auth?.oidc?.issuer) next.auth = { ...config.auth, oidc: { ...config.auth.oidc, issuer: moveAddress(config.auth.oidc.issuer, env.IDENTITY_URL, identity) } };
  return { config: next, values: { IDENTITY_URL: identity, IDENTITY_APP_URL: app }, signIn: { from: env.IDENTITY_APP_URL ?? "", to: app } };
}

/** Keycloak reads the app's address once, when its realm is made, so it is told the new one where it keeps it. */
const SIGN_IN_ADDRESS = `
update client set root_url = :'to' where client_id = 'livepeer' and root_url = :'from';
update redirect_uris set value = :'to' || substr(value, length(:'from') + 1) where :'from' <> '' and starts_with(value, :'from' || '/') and client_id in (select id from client where client_id = 'livepeer');
insert into redirect_uris (client_id, value) select id, :'to' || '/auth/callback' from client where client_id = 'livepeer' and not exists (select 1 from redirect_uris r where r.client_id = client.id and r.value = :'to' || '/auth/callback');
`;
/** The console's Settings page keeps a domain of its own, which wins over the config's. */
const SAVED_ADDRESS = `update instance_settings set settings = jsonb_set(settings, '{domain}', to_jsonb(:'to'::text)) where id = 'instance';`;

/**
 * Puts an unlocked file's contents where the bundle looks for them, with nothing started but the database. If any of it
 * fails, what was written is taken away again, so the same command can be run once more.
 */
export async function unpack({ unlocked, file, password, dir, networkDir, domain, compose, parseEnv, setEnv, say }) {
  const { staging, manifest } = unlocked;
  const made = { files: [], volumes: [] };
  const put = (from, to, mode = 0o600) => {
    if (!existsSync(from) || !lstatSync(from).isFile()) return;
    made.files.push(to);
    copyFileSync(from, to);
    chmodSync(to, mode);
  };
  try {
    for (const name of OWN_FILES) put(path.join(staging, "own", name), path.join(dir, name), name === "instance.config.json" ? 0o644 : 0o600);
    put(path.join(staging, "network", NETWORK_ENV), path.join(networkDir, NETWORK_ENV));
    const secrets = readdirSync(path.join(staging, "network/secrets"));
    if (secrets.length > 0) {
      made.files.push(path.join(networkDir, "secrets"));
      mkdirSync(path.join(networkDir, "secrets"), { recursive: true, mode: 0o700 });
      for (const name of secrets) put(path.join(staging, "network/secrets", name), path.join(networkDir, "secrets", name));
    }

    const [envFile, configFile] = [".env", "instance.config.json"].map((name) => path.join(dir, name));
    const env = parseEnv(readFileSync(envFile, "utf8"));
    const moved = atNewAddress({ config: JSON.parse(readFileSync(configFile, "utf8")), env, domain });
    writeFileSync(configFile, `${JSON.stringify(moved.config, null, 2)}\n`);
    if (Object.keys(moved.values).length > 0) writeFileSync(envFile, setEnv(readFileSync(envFile, "utf8"), moved.values), { mode: 0o600 });

    const { project, names } = volumeNames(compose);
    const there = ["db-data", ...VOLUMES].map((name) => names[name]).filter((name) => name && volumeExists(name));
    if (there.length > 0) throw new Error(`another install has already kept data on this machine (${there.join(", ")}). Restore on a machine that has none`);
    for (const name of ["db-data", ...manifest.volumes]) {
      if (!names[name]) throw new Error(`this version keeps nothing called "${name}"`);
      // Labelled as Compose labels its own, so it takes them as its own.
      must(spawnSync("docker", ["volume", "create", "--label", `com.docker.compose.project=${project}`, "--label", `com.docker.compose.volume=${name}`, names[name]], { encoding: "utf8" }), "a volume couldn't be made");
      made.volumes.push(names[name]);
    }

    say("Putting everything in its place...");
    if (manifest.volumes.length > 0) {
      const mounts = manifest.volumes.flatMap((name) => mount(names[name], `/pack/volumes/${name}`, false));
      await stream("docker", toolbox(mounts, ["-C", "/pack", "-xpf", "-", ...manifest.volumes.map((name) => `volumes/${name}`)], { stdin: true }), { from: [createReadStream(file), open(password)] });
    }

    must(compose(["up", "-d", "--wait", "db"]), "the database couldn't be started");
    for (const database of manifest.databases) {
      if (!DATABASE.test(database)) throw new Error("the file names a database that isn't one of Livepeer's");
      if (database !== "livepeer") must(compose(["exec", "-T", "db", "createdb", "-U", "livepeer", database]), `the database "${database}" couldn't be made`);
      const from = openSync(path.join(staging, "databases", `${database}.sql`), "r");
      try {
        must(compose(psql(database, ["-o", "/dev/null", "--single-transaction"]), { stdin: from }), `the database "${database}" couldn't be filled`);
      } finally {
        closeSync(from);
      }
    }
    if (domain) must(compose(psql("livepeer", ["-v", `to=${domain}`]), { input: SAVED_ADDRESS }), "the console's saved address couldn't be changed");
    if (moved.signIn && manifest.databases.includes("keycloak")) must(compose(psql("keycloak", ["-v", `from=${moved.signIn.from}`, "-v", `to=${moved.signIn.to}`, "--single-transaction"]), { input: SIGN_IN_ADDRESS }), "sign-in couldn't be given its new address");
    return { env: parseEnv(readFileSync(envFile, "utf8")), config: moved.config };
  } catch (error) {
    if (made.volumes.length > 0) {
      compose(["down"]);
      for (const name of made.volumes) spawnSync("docker", ["volume", "rm", name], { stdio: "ignore" });
    }
    for (const entry of made.files) rmSync(entry, { recursive: true, force: true });
    throw error;
  }
}
