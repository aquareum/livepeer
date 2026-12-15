import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/livepeer.mjs", import.meta.url));
const run = (dir, ...args) => spawnSync(process.execPath, [bin, "setup", "--no-start", "--json", "--dir", dir, ...args], { encoding: "utf8" });
const fresh = () => mkdtempSync(path.join(tmpdir(), "livepeer-mode-"));
const config = (dir) => JSON.parse(readFileSync(path.join(dir, "instance.config.json"), "utf8"));
const said = (result) => JSON.parse(result.stdout);

test("a script is asked nothing and takes the preset's mode", () => {
  const [full, headless] = [fresh(), fresh()];
  assert.equal(said(run(full)).payments_mode, "merchant");
  assert.equal(said(run(headless, "--preset", "headless")).payments_mode, "owner");
});

test("--mode owner closes open sign-up to invitations, unless sign-up is named too", () => {
  const dir = fresh();
  assert.equal(run(dir, "--mode", "owner").status, 0);
  assert.deepEqual([config(dir).payments.mode, config(dir).auth.signUp, config(dir).surfaces.app], ["owner", "invite", true]);

  const closed = fresh();
  assert.equal(run(closed, "--mode", "owner", "--sign-up", "closed").status, 0);
  assert.equal(config(closed).auth.signUp, "closed");
});

test("open sign-up is refused for an owner, and for anyone with the app off", () => {
  const owner = run(fresh(), "--mode", "owner", "--sign-up", "open");
  assert.equal(owner.status, 3);
  assert.match(said(owner).error, /spend your money/);
  const portal = run(fresh(), "--preset", "headless", "--mode", "merchant", "--sign-up", "open");
  assert.equal(portal.status, 3);
  assert.match(said(portal).error, /app off/);
});

test("--mode changes an existing config and says so", () => {
  const dir = fresh();
  assert.equal(run(dir).status, 0);
  assert.deepEqual([said(run(dir, "--mode", "owner")).config, config(dir).payments.mode], ["updated (mode)", "owner"]);
  assert.equal(said(run(dir)).config, "kept");
});

test("a mode that is neither is refused", () => {
  const result = run(fresh(), "--mode", "reseller");
  assert.equal(result.status, 2);
  assert.match(said(result).error, /expected owner or merchant/);
});
