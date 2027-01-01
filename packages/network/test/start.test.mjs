// The real programs, on a throwaway wallet with nothing in it. No job is run. It needs `livepeer-network build` first and
// the network, so it is skipped where they aren't built; .github/workflows/network.yml runs it on Linux and macOS.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { walletFlags } from "@livepeer/cli/lib/clearinghouse.mjs";

import { chainTool } from "../lib/chain.mjs";
import { isBuilt, programsFolder, programsIn } from "../lib/programs.mjs";
import { startOwn, walletCopy } from "../lib/own.mjs";
import { bareEnv, prepare, start, walletIn } from "../lib/run.mjs";

const bin = fileURLToPath(new URL("../bin/livepeer-network.mjs", import.meta.url));
const skip = isBuilt() || process.env.LIVEPEER_NETWORK_REQUIRED ? false : "the programs aren't built";
const PORT = 18_090;

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** A folder with an empty wallet made for the test. */
async function withWallet() {
  const dir = mkdtempSync(path.join(tmpdir(), "livepeer network "));
  prepare(dir);
  const secrets = path.join(dir, "secrets");
  writeFileSync(path.join(secrets, "keystore-password"), "throwaway", { mode: 0o600 });
  await chainTool({ program: programsIn(programsFolder()).chain, secrets, env: bareEnv() })(["account", "create", ...walletFlags(secrets)]);
  assert.match(walletIn(dir), /^0x[0-9a-f]{40}$/i);
  return dir;
}

const pidsIn = (dir) => readFileSync(path.join(dir, "run", "pids"), "utf8").split("\n").map(Number).slice(1);

test("stopping the command while it is starting leaves nothing running", { skip, timeout: 60_000 }, async () => {
  const dir = await withWallet();
  const command = spawn(process.execPath, [bin, "start", "--dir", dir, "--port", String(PORT + 2)], { stdio: ["ignore", "pipe", "inherit"] });
  const exited = new Promise((resolve) => command.once("exit", resolve));
  await new Promise((resolve) => command.stdout.once("data", resolve));
  const pids = pidsIn(dir);
  assert.ok(pids.length > 0 && pids.length < 5);
  command.kill("SIGTERM");
  assert.equal(await exited, 0);
  assert.deepEqual(pids.filter(alive), []);
});

test("everything starts, the engine takes a customer, and one stopping stops the rest", { skip, timeout: 180_000 }, async () => {
  const dir = await withWallet();
  const programs = programsIn(programsFolder());
  const network = await start({ dir, port: PORT, programs });
  try {
    await assert.rejects(start({ dir, port: PORT + 1, programs }), /already running/);

    const admin = execFileSync(process.execPath, [bin, "admin-key", "--dir", dir], { encoding: "utf8" }).trim();
    const call = async (method, route, token, body) => {
      const answer = await fetch(`${network.url}${route}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const data = await answer.json();
      assert.ok(answer.ok, `${method} ${route}: ${answer.status} ${JSON.stringify(data)}`);
      return data;
    };
    // The engine asks the clearinghouse for this one, so it shows that the two agree on their credentials.
    const tenant = await call("POST", "/v1/clearinghouse/tenants", admin, { name: "Test", amount: { amount: "0.01", currency: "USD" }, operation_ref: "test-tenant" });
    const grant = await call("GET", "/v1/clearinghouse/grant", tenant.admin_key.token);
    assert.equal(Number(grant.total.amount), 0.01);
  } catch (error) {
    await network.stop();
    throw error;
  }

  const pids = pidsIn(dir);
  assert.equal(pids.length, 5);
  assert.ok(pids.every(alive));
  process.kill(pids[2]);
  assert.match((await network.ended).message, /^signer stopped/);
  assert.deepEqual(pids.filter(alive), []);
});

test("an app's own gateway is made the first time, kept, and taken up again after the app was killed", { skip, timeout: 180_000 }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "livepeer own "));
  const options = { dir, folder: programsFolder(), port: PORT, instance: "http://127.0.0.1:1", name: "Mine" };
  const own = await startOwn(options);
  const grantOf = async ({ ENGINE_URL, ENGINE_READER_TOKEN }) => (await fetch(`${ENGINE_URL}/v1/clearinghouse/grant`, { headers: { authorization: `Bearer ${ENGINE_READER_TOKEN}` } })).json();
  const pids = pidsIn(dir);
  try {
    assert.equal(Number((await grantOf(own.env)).total.amount), 0.01);
    assert.ok(walletCopy(dir).includes(own.env.PAYER_ADDRESS));
  } finally {
    // As if the app had died: what is left is another process's to find. This one is still here, so it isn't stopped itself.
    writeFileSync(path.join(dir, "run", "pids"), pids.join("\n"));
  }
  const again = await startOwn(options);
  try {
    assert.deepEqual(pids.slice(0, 4).filter(alive), []);
    assert.deepEqual(again.env, own.env);
    assert.equal((await grantOf(again.env)).name, "Mine");
  } finally {
    await again.stop();
  }
});
