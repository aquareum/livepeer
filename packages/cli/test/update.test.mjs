import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { run } from "../lib/clearinghouse-setup.mjs";
import { compareVersions, cutOff, listen, readable, updater } from "../lib/update.mjs";

const sh = (cwd, ...args) => {
  const done = spawnSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...args], { cwd, encoding: "utf8" });
  assert.equal(done.status, 0, done.stderr);
  return done.stdout.trim();
};
const release = (folder, version, more = {}) => writeFileSync(path.join(folder, "release.config.json"), JSON.stringify({ version, ...more }));

/** A checkout of 0.1.0 whose origin has published 0.2.0, and a Docker that says what it was asked. */
function instance({ next = {}, same = [], runs = ["migrate", "app", "db", "engine"], size = 9_000_000, edit = {}, stale = [], fails = () => false, quiet = [{ go: true }], down = () => false } = {}) {
  const home = mkdtempSync(path.join(tmpdir(), "livepeer-update-"));
  const origin = path.join(home, "origin");
  mkdirSync(origin);
  sh(origin, "init", "-q", "-b", "main");
  writeFileSync(path.join(origin, ".gitignore"), ".env*\n.data/\n");
  release(origin, "0.1.0");
  sh(origin, "add", "-A");
  sh(origin, "commit", "-qm", "one");
  const root = path.join(home, "live");
  sh(home, "clone", "-q", origin, root);
  release(origin, "0.2.0", next);
  for (const [file, text] of Object.entries(edit)) {
    mkdirSync(path.dirname(path.join(origin, file)), { recursive: true });
    writeFileSync(path.join(origin, file), text);
  }
  sh(origin, "add", "-A");
  sh(origin, "commit", "-qm", "two");
  sh(origin, "tag", "v0.2.0");
  writeFileSync(path.join(root, ".env"), "APP_VERSION=0.1.0\n");

  const asked = [];
  const told = [];
  const carried = [];
  // What the settings say of each part, which is another thing in the new version unless it is one of `same`.
  const mark = (name) => (same.includes(name) ? `${name}-same` : `${name}-${readFileSync(path.join(root, ".env"), "utf8").trim()}`);
  const answer = (stdout = "") => ({ ok: true, stdout, stderr: "" });
  const docker = (kind) => async (args) => {
    const line = `${kind} ${args.join(" ")}`;
    asked.push(line);
    if (fails(line, asked)) return { ok: false, stdout: "", stderr: "it broke" };
    if (args[0] === "ps") return answer(runs.map((name) => JSON.stringify({ Service: name, State: name === "migrate" ? "exited" : down(name, asked) ? "restarting" : "running", Health: "", ExitCode: 0, ID: name })).join("\n"));
    if (args[0] === "cp" && args[1].startsWith("db:")) writeFileSync(args[2], "");
    if (line.includes("pg_database_size")) return answer(String(size));
    if (args[0] === "config" && args[1] === "--hash") return answer(runs.map((name) => `${name} ${mark(name)}`).join("\n"));
    if (args[0] === "config" && args[1] === "--format") return answer(JSON.stringify({ services: Object.fromEntries(runs.map((name) => [name, {}])) }));
    if (args[2]?.includes("config-hash")) return answer(stale.includes(args.at(-1)) ? "another" : mark(args.at(-1)));
    if (args.includes("psql")) return answer("livepeer\npostgres");
    if (args[0] === "config") return answer([...runs, "engine-image"].join("\n"));
    // The migrations ran from an image of the app's that was built again since.
    return answer(args[0] === "inspect" ? `sha256:${args.at(-1)} livepeer-${args.at(-1).replace("migrate", "app")}:0.1.0` : "");
  };
  const made = updater({
    root, dir: root, pace: 0,
    git: (args) => run("git", ["-C", root, ...args]),
    docker: docker("docker"),
    compose: docker("compose"),
    livepeer: async (args) => {
      const line = `livepeer ${args.join(" ")}`;
      asked.push(line);
      if (args.includes("--build-only")) writeFileSync(path.join(root, ".env"), "APP_VERSION=0.2.0\n");
      return fails(line, asked) ? { ok: false, stdout: "", stderr: "the app did not become healthy" } : answer();
    },
    readEnv: () => ({}),
    report: async (step, about) => void told.push([step, about.why ?? null]),
    askQuiet: async (_version, carryOn) => (carried.push(carryOn), quiet.length > 1 ? quiet.shift() : quiet[0]),
    healthy: async () => true,
  });
  const at = () => ({ version: JSON.parse(readFileSync(path.join(root, "release.config.json"), "utf8")).version, env: readFileSync(path.join(root, ".env"), "utf8").trim() });
  return { ...made, root, origin, asked, told, carried, at };
}
const OLD = { version: "0.1.0", env: "APP_VERSION=0.1.0" };
const NEW = { version: "0.2.0", env: "APP_VERSION=0.2.0" };
const where = (asked, start) => asked.findIndex((line) => line.startsWith(start));

test("an update is built first, waits for what is being made, is copied, and opens the app last", async () => {
  const { update, asked, told, at, root } = instance({ quiet: [{ go: false, making: 2 }, { go: false, making: 1 }, { go: true }] });
  assert.deepEqual(await update(), { outcome: "done", version: "0.2.0" });
  assert.deepEqual(at(), NEW);
  const order = ["livepeer upgrade --build-only", "compose stop", "compose exec -T db pg_dump", "compose up -d --no-build", "livepeer upgrade --built --network"].map((start) => where(asked, start));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(!order.includes(-1));
  // The database is what is copied from, and the app isn't among the first to start.
  assert.equal(asked.find((line) => line.startsWith("compose stop")), "compose stop app engine");
  assert.equal(asked.find((line) => line.startsWith("compose up")), "compose up -d --no-build db engine");
  assert.deepEqual(told.map(([step]) => step), ["building", "installing", "done"]);
  assert.ok(!existsSync(path.join(root, ".data/update.json")));
  assert.deepEqual(await update(), { outcome: "current", version: null });
});

test("a new version that doesn't start is taken away, with the old code, settings, images and data back", async () => {
  const { update, asked, told, at } = instance({ fails: (line) => line === "livepeer upgrade --built --network" });
  const ended = await update();
  assert.equal(ended.outcome, "went_back");
  assert.match(ended.why, /did not become healthy/);
  assert.deepEqual(at(), OLD);
  const back = asked.slice(where(asked, "livepeer upgrade --built --network"));
  assert.ok(back.includes("docker tag livepeer-before-update:app livepeer-app:0.1.0"));
  assert.ok(!asked.some((line) => line.includes("before-update:migrate")));
  assert.ok(back.some((line) => line.includes("pg_restore")));
  assert.ok(back.some((line) => line.includes("livepeer_engine-data:/to")));
  // Never the wallet's own: it could promise the same money twice.
  assert.ok(!back.some((line) => line.includes("paid-state")));
  assert.equal(told.at(-1)[0], "went_back");
});

test("a part that starts and falls over sends it back too, before the app was opened", async () => {
  const { update, asked, at } = instance({ down: (name, done) => name === "engine" && done.includes("compose config --services") && !done.some((line) => line.includes("pg_restore")) });
  const ended = await update();
  assert.deepEqual([ended.outcome, ended.why], ["went_back", "engine didn't start"]);
  assert.equal(where(asked, "livepeer upgrade --built --network"), -1);
  assert.deepEqual(at(), OLD);
});

test("an engine that is the same in both versions is never stopped, and the rest is ready before the app goes", async () => {
  const runs = ["migrate", "app", "db", "engine", "signer", "clearinghouse", "discovery"];
  const { update, asked, carried } = instance({ runs, same: ["db", "engine", "signer", "clearinghouse"] });
  assert.equal((await update()).outcome, "done");
  assert.deepEqual(carried, [true]);
  assert.deepEqual(asked.filter((line) => /^compose (stop|up)/.test(line)), ["compose stop discovery", "compose up -d --no-build discovery", "compose stop app"]);
  // Its records are still being written, so they are no part of the copy. The image it runs on keeps its name.
  assert.ok(!asked.some((line) => line.includes("engine-data")));
  assert.ok(where(asked, "docker tag livepeer-before-update:engine livepeer-engine:0.1.0") > where(asked, "livepeer upgrade --build-only"));
  assert.ok(where(asked, "compose exec -T db pg_dump") > where(asked, "compose stop app"));
});

test("going back leaves the engine alone too", async () => {
  const { update, asked, at } = instance({ same: ["db", "engine"], fails: (line) => line === "livepeer upgrade --built --network" });
  assert.equal((await update()).outcome, "went_back");
  assert.ok(!asked.some((line) => line.startsWith("compose stop") && line.includes("engine")));
  assert.ok(!asked.some((line) => line.includes("engine-data")));
  assert.deepEqual(at(), OLD);
});

test("videos are waited for when any part they are made through changes, or the app would be away too long", async () => {
  const runs = ["app", "db", "engine", "signer", "clearinghouse"];
  const all = ["db", "engine", "signer", "clearinghouse"];
  const changes = [{ same: ["db", "engine", "clearinghouse"] }, { same: all, edit: { "deploy/config/signer.toml": "new" } }, { same: all, stale: ["engine"] }];
  for (const change of changes) {
    const { update, asked, carried } = instance({ runs, ...change });
    assert.equal((await update()).outcome, "done");
    assert.deepEqual(carried, [false]);
    assert.ok(asked.includes("compose stop app engine signer clearinghouse"));
  }
  const large = instance({ runs, same: all, size: 9_000_000_000 });
  await large.update();
  assert.deepEqual(large.carried, [false]);
  assert.ok(!large.asked.some((line) => line.startsWith("compose stop") && line.includes("engine")));
});

test("one that can't be built, or is called off, stops nothing", async () => {
  const broken = instance({ fails: (line) => line.startsWith("livepeer upgrade --build-only") });
  assert.equal((await broken.update()).outcome, "failed");
  const off = instance({ quiet: [{ go: false, making: 1 }, { cancelled: true }] });
  assert.equal((await off.update()).outcome, "cancelled");
  for (const { asked, at } of [broken, off]) {
    assert.equal(where(asked, "compose stop"), -1);
    assert.deepEqual(at(), OLD);
  }
});

test("a copy that can't be made starts the old version again and installs nothing", async () => {
  const { update, asked, at } = instance({ fails: (line) => line.includes("pg_dump") });
  assert.equal((await update()).outcome, "failed");
  assert.ok(asked.some((line) => line === "compose up -d --no-build migrate app db engine"));
  assert.equal(where(asked, "livepeer upgrade --built --network"), -1);
  assert.deepEqual(at(), OLD);
});

test("only a published version that follows this one is installed", async () => {
  const why = async (made, options) => (await made.update(options)).why;
  assert.match(await why(instance(), { to: "0.9.0" }), /no published version 0\.9\.0/);
  assert.match(await why(instance({ next: { updatesFrom: "0.1.5" } })), /can't be installed by itself over 0\.1\.0/);

  const changed = instance();
  release(changed.root, "0.1.0", { mine: true });
  assert.match(await why(changed), /were changed here/);
  sh(changed.root, "commit", "-qam", "mine");
  assert.match(await why(changed), /commits of its own/);

  const elsewhere = instance();
  sh(elsewhere.origin, "checkout", "-qb", "side");
  release(elsewhere.origin, "0.3.0");
  sh(elsewhere.origin, "commit", "-qam", "side");
  sh(elsewhere.origin, "tag", "v0.3.0");
  assert.match(await why(elsewhere), /isn't on Livepeer's main branch/);
  assert.deepEqual(elsewhere.at(), OLD);
});

test("one that the server cut off is put back by the next, and two never run at once", async () => {
  const made = instance({ fails: (line) => line === "livepeer upgrade --built --network" });
  const files = path.join(made.root, ".data");
  mkdirSync(files, { recursive: true });
  writeFileSync(path.join(made.root, ".env.before-update"), "APP_VERSION=0.1.0\n");
  const from = sh(made.root, "rev-parse", "HEAD");
  sh(made.root, "pull", "-q");
  writeFileSync(path.join(made.root, ".env"), "APP_VERSION=0.2.0\n");
  writeFileSync(path.join(files, "update.json"), JSON.stringify({ phase: "installing", from: { version: "0.1.0", commit: from }, to: { version: "0.2.0" }, services: ["app", "db"], images: [], env: path.join(made.root, ".env.before-update"), copy: "/none", copied: { databases: ["livepeer"], volumes: [] } }));
  const lock = path.join(files, "update.lock");
  writeFileSync(lock, "");
  assert.equal(cutOff(made.root), false);
  await assert.rejects(made.update(), /already running/);
  utimesSync(lock, new Date(0), new Date(0));
  assert.equal(cutOff(made.root), true);
  assert.equal((await made.update()).outcome, "went_back");
  assert.deepEqual(made.at(), OLD);
  assert.equal(cutOff(made.root), false);
});

test("the helper starts what it is asked for only when that is a version", async () => {
  const started = [];
  const answers = [null, { install: null }, { install: "0.2.0; rm -rf /" }, { install: "0.2.0" }];
  await listen({ ask: async () => answers.shift() ?? null, start: async (version) => (started.push(version), { ok: true, stderr: "" }), say: () => undefined, pace: 0, rounds: 5 });
  assert.deepEqual(started, ["0.2.0"]);
});

test("an update the helper can't start is said to have failed, and not left as under way", async () => {
  const told = [];
  const answers = [{ install: "0.2.0" }];
  await listen({ ask: async () => answers.shift() ?? null, start: async () => ({ ok: false, stderr: "pulling\nno space left on device\n" }), failed: async (...said) => void told.push(said), say: () => undefined, pace: 0, rounds: 2 });
  assert.deepEqual(told, [["0.2.0", "The helper on the server couldn't start it: no space left on device"]]);
});

test("versions are ordered by number, and an SSH address is read over https", () => {
  assert.deepEqual(["0.10.0", "0.2.0", "v0.9.1"].sort(compareVersions), ["0.2.0", "v0.9.1", "0.10.0"]);
  assert.equal(readable("git@github.com:acme/video.git"), "https://github.com/acme/video.git");
  assert.equal(readable("https://github.com/acme/video.git"), "https://github.com/acme/video.git");
});
