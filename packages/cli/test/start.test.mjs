import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { installPayments } from "../lib/clearinghouse-setup.mjs";

const bin = fileURLToPath(new URL("../bin/livepeer.mjs", import.meta.url));
const fresh = () => mkdtempSync(path.join(tmpdir(), "livepeer-start-"));

/** A `docker` of our own, first on the PATH: `script` is what it does with its arguments. */
function docker(script) {
  const folder = fresh();
  writeFileSync(path.join(folder, "docker"), `#!/bin/sh\necho "$*" >> "${folder}/asked"\n${script}\n`, { mode: 0o755 });
  return { path: `${folder}${path.delimiter}${process.env.PATH}`, asked: () => readFileSync(path.join(folder, "asked"), "utf8") };
}

function setup(dir, PATH, ...args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [bin, "setup", "--mock-only", "--json", "--dir", dir, ...args], { env: { ...process.env, PATH } });
    let stdout = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.on("close", (status) => resolve({ status, said: JSON.parse(stdout) }));
  });
}

/** An app that is up, and says whether anyone owns it. */
async function app(owner) {
  const server = createServer((_request, response) => response.setHeader("content-type", "application/json").end(JSON.stringify({ status: "ok", owner: owner() })));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: String(server.address().port), close: () => server.close() };
}

test("with Docker installed and not running, setup says so before it writes anything", async () => {
  const dir = fresh();
  const { status, said } = await setup(dir, docker('[ "$1" = info ] && exit 1; exit 0').path);
  assert.equal(status, 4);
  assert.match(said.error, /isn't answering/);
  assert.equal(existsSync(path.join(dir, ".env")), false);
});

test("the owner's link is given again after a first run that failed, and not once there is an owner", async () => {
  const dir = fresh();
  let owner = "none";
  const { port, close } = await app(() => owner);
  try {
    const failed = await setup(dir, docker('case "$*" in *" up "*) exit 1;; esac; exit 0').path, "--port", port);
    assert.equal(failed.status, 5);
    assert.equal(failed.said.owner_invitation, undefined);

    const working = docker("exit 0").path;
    const again = await setup(dir, working);
    assert.equal(again.status, 0);
    assert.match(again.said.owner_invitation.url, /\/join\/operator\//);

    owner = "set";
    assert.equal((await setup(dir, working)).said.owner_invitation, undefined);
  } finally {
    close();
  }
});

test("a port someone else is using is named, with the way round it", async () => {
  const busy = docker('case "$*" in *" up "*) echo "Error response from daemon: failed to bind host port 127.0.0.1:3000/tcp: address already in use" >&2; exit 1;; esac; exit 0');
  const { status, said } = await setup(fresh(), busy.path);
  assert.equal(status, 5);
  assert.match(said.error, /^port 3000 is already in use.*--port 3210$/);
  // Docker Desktop words it differently.
  const desktop = docker('case "$*" in *" up "*) echo "Bind for 0.0.0.0:3000 failed: port is already allocated" >&2; exit 1;; esac; exit 0');
  assert.match((await setup(fresh(), desktop.path)).said.error, /^port 3000 is already in use/);
});

test("the wallet's tool is given a home it can open, since it doesn't run as the image's own account", async () => {
  const folder = fresh();
  const tool = docker("echo 'stopped here' >&2; exit 1");
  const { PATH } = process.env;
  const { fetch } = globalThis;
  process.env.PATH = tool.path;
  globalThis.fetch = async () => Response.json({ jsonrpc: "2.0", id: 1, result: "0xa4b1" });
  const wrote = process.stdout.write;
  try {
    const tools = { env: () => ({ NETWORK_USER: "1000:1000" }), save: () => {}, compose: async () => ({ ok: true }), image: "signer" };
    // Enter: a new wallet.
    setTimeout(() => process.stdin.emit("data", Buffer.from("\n")), 200);
    process.stdout.write = () => true;
    await assert.rejects(installPayments({ folder, tools }), /stopped here/);
  } finally {
    process.stdout.write = wrote;
    process.stdin.pause();
    globalThis.fetch = fetch;
    process.env.PATH = PATH;
  }
  assert.match(tool.asked(), /--env HOME=\/tmp .*livepeer-chain signer account create/);
});
