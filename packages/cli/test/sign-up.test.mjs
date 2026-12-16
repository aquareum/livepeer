import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/livepeer.mjs", import.meta.url));
const run = (dir, ...args) => spawnSync(process.execPath, [bin, "setup", "--no-start", "--json", "--dir", dir, ...args], { encoding: "utf8" });
const fresh = () => mkdtempSync(path.join(tmpdir(), "livepeer-sign-up-"));
const config = (dir) => JSON.parse(readFileSync(path.join(dir, "instance.config.json"), "utf8"));
const said = (result) => JSON.parse(result.stdout);

test("a new config is closed or by invitation unless setup is told otherwise", () => {
  const headless = fresh();
  assert.equal(said(run(headless, "--preset", "headless")).sign_up, "closed");
  assert.equal(config(headless).auth.signUp, "closed");

  const full = fresh();
  assert.equal(said(run(full)).sign_up, "invite");

  const offered = fresh();
  const result = run(offered, "--preset", "headless", "--sign-up", "invite");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual([said(result).sign_up, said(result).config], ["invite", "written"]);
  assert.equal(config(offered).auth.signUp, "invite");
  // Nothing else of the preset changes.
  assert.equal(config(offered).surfaces.app, false);
  assert.equal(config(offered).auth.provider, "mock");
});

test("--sign-up changes an existing config, and a setup without it leaves the config alone", () => {
  const dir = fresh();
  assert.equal(run(dir, "--preset", "headless").status, 0);

  const invited = said(run(dir, "--sign-up", "invite"));
  assert.deepEqual([invited.sign_up, invited.config], ["invite", "updated (sign-up)"]);
  assert.equal(config(dir).auth.signUp, "invite");

  const again = said(run(dir));
  assert.deepEqual([again.sign_up, again.config], ["invite", "kept"]);
  // Asking for what it already says writes nothing.
  assert.equal(said(run(dir, "--sign-up", "invite")).config, "kept");
});

test("--sign-up with the bundle's own sign-in says both changes", () => {
  const dir = fresh();
  assert.equal(run(dir, "--preset", "headless").status, 0);
  assert.equal(said(run(dir, "--identity", "--sign-up", "invite")).config, "updated (sign-in, sign-up)");
  assert.equal(config(dir).auth.provider, "oidc");
  assert.equal(config(dir).auth.signUp, "invite");
});

test("a value that is not open, invite or closed is refused, and nothing is written", () => {
  const dir = fresh();
  const result = run(dir, "--sign-up", "everyone");
  assert.equal(result.status, 2);
  assert.match(said(result).error, /unknown --sign-up "everyone" \(expected open, invite or closed\)/);
  assert.throws(() => config(dir));
});
