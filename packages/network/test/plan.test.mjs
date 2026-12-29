import assert from "node:assert/strict";
import { test } from "node:test";

import { PORTS, plan, sqliteAddress } from "../lib/plan.mjs";
import { pins } from "../lib/programs.mjs";
import { bareEnv, cannotRun, parseEnv } from "../lib/run.mjs";

const ports = Object.fromEntries([...PORTS, "engine"].map((name, index) => [name, 5000 + index]));
const programs = { engine: "lpb", discovery: "discovery", clearinghouse: "clearinghouse", signer: "signer", chain: "chain" };
const planned = plan({ dir: "/d", programs, ports, networkEnv: { LPB_SECRET_KEY: "key" }, address: "0xabc" });

test("only the signer and the program that sets ETH aside are told where the wallet is", () => {
  const told = planned.filter(({ args, env }) => /keystore/.test(JSON.stringify([args, env]))).map(({ name }) => name);
  assert.deepEqual(told, ["signer"]);
  assert.deepEqual(planned.filter(({ args }) => args.includes(programs.chain)).map(({ name }) => name), ["wallet"]);
});

test("nothing is reachable from another machine", () => {
  const said = JSON.stringify(planned);
  assert.doesNotMatch(said, /0\.0\.0\.0|unsafe@/);
  for (const flag of ["--listen", "--metrics-listen", "--enable-management-api", "--enable-auth-webhook", "--kafka-bind"]) {
    for (const { args } of planned) if (args.includes(flag)) assert.match(args[args.indexOf(flag) + 1], /^127\.0\.0\.1:\d+$/);
  }
});

test("the engine's own keys go to the engine only, and nothing of ours is passed on", () => {
  assert.deepEqual(planned.filter(({ env }) => env?.LPB_SECRET_KEY).map(({ name }) => name), ["engine"]);
  assert.deepEqual(bareEnv({ PATH: "/bin", Path: "C:\\", STRIPE_SECRET_KEY: "x", LPB_SECRET_KEY: "x" }), { PATH: "/bin", Path: "C:\\" });
});

test("a database's address is right on both kinds of path", () => {
  assert.equal(sqliteAddress("/d/engine.db"), "sqlite+aiosqlite:////d/engine.db");
  assert.equal(sqliteAddress("C:\\d\\engine.db"), "sqlite+aiosqlite:///C:/d/engine.db");
});

test("a repository named without an owner is the organisation's", () => {
  const release = { org: "org", engine: { repo: "engine", ref: "1" }, provider: { repo: "a/b", ref: "2" }, signer: { repo: "a/c", ref: "3" } };
  assert.deepEqual(pins(release), { engine: { repo: "org/engine", ref: "1" }, clearinghouse: { repo: "a/b", ref: "2" }, node: { repo: "a/c", ref: "3" } });
});

test("network.env is read as it is written", () => {
  assert.deepEqual(parseEnv("A=1\n# no\nLPB_SECRET_KEY=ab_-c=\r\n"), { A: "1", LPB_SECRET_KEY: "ab_-c=" });
});

test("Windows is refused before anything is made there", () => {
  assert.match(cannotRun("win32"), /Windows/);
  assert.equal(cannotRun("darwin"), null);
  assert.equal(cannotRun("linux"), null);
});
