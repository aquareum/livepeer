import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { open, seal } from "../lib/locked-file.mjs";
import { MOVED, alreadyHere, atNewAddress } from "../lib/move.mjs";

const PASSWORD = "correct horse battery";
const MB = 1024 * 1024;
const bin = fileURLToPath(new URL("../bin/livepeer.mjs", import.meta.url));
const fresh = () => mkdtempSync(path.join(tmpdir(), "livepeer-move-"));
const cli = (dir, args, input = "") => spawnSync(process.execPath, [bin, ...args, "--json", "--dir", dir], { encoding: "utf8", input, env: { ...process.env, NETWORK_DIR: path.join(dir, "network") } });

/** A stream's bytes, handed over in chunks of `size`. */
const chunks = (bytes, size = 65_536) => Readable.from((function* () { for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size); })());
const all = async (source) => Buffer.concat(await Array.fromAsync(source));
const locked = (bytes, password = PASSWORD) => all(seal(password)(chunks(bytes)));
const opened = (bytes, password = PASSWORD, size) => all(open(password)(chunks(bytes, size)));

test("a locked file opens to what was put in, whatever its size", async () => {
  for (const size of [0, 1, MB - 1, MB, MB + 1, 3 * MB]) {
    const bytes = randomBytes(size);
    assert.ok((await opened(await locked(bytes))).equals(bytes), `${size} bytes`);
  }
  const bytes = randomBytes(2 * MB + 5);
  assert.ok((await opened(await locked(bytes), PASSWORD, 777)).equals(bytes));
});

test("the wrong password, a changed byte and a file cut short are each refused, and nothing in it can be read", async () => {
  const bytes = Buffer.concat([Buffer.from("SESSION_SECRET=abc"), randomBytes(2 * MB)]);
  const file = await locked(bytes);
  assert.equal(file.includes("SESSION_SECRET"), false);
  await assert.rejects(opened(file, "correct horse batterz"), /password doesn't open/);
  const changed = Buffer.from(file);
  changed[changed.length - 40] ^= 1;
  await assert.rejects(opened(changed), /damaged/);
  await assert.rejects(opened(file.subarray(0, file.length - 10)), /cut short/);
  // Cut exactly between two pieces, where every piece that is left is a good one.
  await assert.rejects(opened(file.subarray(0, 27 + 4 + MB + 16)), /cut short/);
  await assert.rejects(opened(Buffer.concat([file, Buffer.from("more")])), /damaged/);
  await assert.rejects(opened(Buffer.from("PK")), /isn't a file/);
  await assert.rejects(opened(randomBytes(100)), /isn't a file/);
});

test("a new domain moves the app and its own sign-in with it", () => {
  const config = { name: "Acme", auth: { provider: "oidc", oidc: { issuer: "http://identity.localhost:8180/identity/realms/livepeer", clientId: "livepeer" } } };
  const env = { IDENTITY_URL: "http://identity.localhost:8180/identity", IDENTITY_APP_URL: "http://localhost:3000" };
  const moved = atNewAddress({ config, env, domain: "video.acme.com" });
  assert.equal(moved.config.domain, "video.acme.com");
  assert.equal(moved.config.auth.oidc.issuer, "https://video.acme.com/identity/realms/livepeer");
  assert.deepEqual(moved.values, { IDENTITY_URL: "https://video.acme.com/identity", IDENTITY_APP_URL: "https://video.acme.com" });
  assert.deepEqual(moved.signIn, { from: "http://localhost:3000", to: "https://video.acme.com" });
  assert.equal(config.domain, undefined);
});

test("someone else's sign-in keeps its address, and with no new domain nothing changes", () => {
  const config = { name: "Acme", domain: "old.acme.com", auth: { provider: "oidc", oidc: { issuer: "https://id.acme.com", clientId: "x" } } };
  const moved = atNewAddress({ config, env: {}, domain: "video.acme.com" });
  assert.equal(moved.config.auth.oidc.issuer, "https://id.acme.com");
  assert.deepEqual([moved.values, moved.signIn], [{}, null]);
  assert.equal(atNewAddress({ config, env: {} }).config, config);
});

test("a copy that was moved stays off", () => {
  const dir = fresh();
  writeFileSync(path.join(dir, MOVED), "{}");
  for (const command of ["setup", "upgrade", "backup", "move", "connect-engine"]) {
    const { status, stdout } = cli(dir, [command]);
    assert.equal(status, 2, command);
    assert.match(JSON.parse(stdout).error, /moved to another machine/);
  }
  assert.match(JSON.parse(cli(dir, ["setup", "--undo", "--no-start"]).stdout).error, /moved to another machine/);
  assert.equal(cli(dir, ["move", "--undo"]).status, 2);
  assert.deepEqual(readdirSync(dir), [MOVED]);
  assert.equal(cli(dir, ["move", "--undo", "--yes"]).status, 0);
  assert.deepEqual(readdirSync(dir), []);
});

test("restoring never writes over an instance, and says what it needs", () => {
  const dir = fresh();
  assert.equal(alreadyHere({ dir, networkDir: path.join(dir, "network") }), null);
  assert.match(JSON.parse(cli(dir, ["restore", "nowhere.livepeer"]).stdout).error, /isn't there/);
  writeFileSync(path.join(dir, ".env"), "SESSION_SECRET=keep\n");
  writeFileSync(path.join(dir, "a.livepeer"), "x");
  const { status, stdout } = cli(dir, ["restore", path.join(dir, "a.livepeer"), "--password-stdin"], PASSWORD);
  assert.equal(status, 2);
  assert.match(JSON.parse(stdout).error, /already set up here/);
});
