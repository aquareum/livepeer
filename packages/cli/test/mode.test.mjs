import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/livepeer.mjs", import.meta.url));
const run = (dir, ...args) => spawnSync(process.execPath, [bin, "setup", "--no-start", "--json", "--dir", dir, ...args], { encoding: "utf8" });
const fresh = () => mkdtempSync(path.join(tmpdir(), "livepeer-mode-"));
const config = (dir) => JSON.parse(readFileSync(path.join(dir, "instance.config.json"), "utf8"));
const said = (result) => JSON.parse(result.stdout);

test("a script is asked nothing, and a new instance isn't selling or open", () => {
  const [full, headless] = [fresh(), fresh()];
  const made = said(run(full));
  assert.deepEqual([made.payments_mode, made.sign_up], ["owner", "invite"]);
  assert.equal(said(run(headless, "--preset", "headless")).payments_mode, "owner");
});

test("setup makes the directory it is given", () => {
  const dir = path.join(fresh(), "instances", "mine");
  assert.equal(run(dir).status, 0);
  assert.equal(config(dir).payments.mode, "owner");
});

test("selling from the first day still lets nobody in uninvited, unless sign-up is named too", () => {
  const made = said(run(fresh(), "--mode", "merchant"));
  assert.deepEqual([made.payments_mode, made.sign_up], ["merchant", "invite"]);
  const open = said(run(fresh(), "--mode", "merchant", "--sign-up", "open"));
  assert.deepEqual([open.payments_mode, open.sign_up], ["merchant", "open"]);
});

test("a config that was already there, or is handed to setup, keeps its own answer", () => {
  const dir = fresh();
  assert.equal(run(dir, "--mode", "merchant", "--sign-up", "open").status, 0);
  const again = said(run(dir));
  assert.deepEqual([again.config, again.payments_mode, again.sign_up], ["kept", "merchant", "open"]);
  const given = said(run(fresh(), "--config", path.join(dir, "instance.config.json")));
  assert.deepEqual([given.payments_mode, given.sign_up], ["merchant", "open"]);
});

test("setup and doctor say whether it sells, and never which kind of business it is", () => {
  const dir = fresh();
  const spoken = (...args) => spawnSync(process.execPath, [bin, ...args, "--dir", dir], { encoding: "utf8" }).stdout;
  assert.match(spoken("setup", "--no-start"), /selling: off\. You pay for everything that runs here\. Turn it on in the console/);
  assert.match(spoken("setup", "--no-start", "--mode", "merchant"), /selling: on\./);
  const doctor = spoken("doctor");
  assert.match(doctor, /selling.*on: customers pay/);
  assert.doesNotMatch(doctor, /merchant/);
});

test("with a live engine, one that sells is told how to take cards until its Stripe keys are there", () => {
  const dir = fresh();
  const setup = () => {
    const result = spawnSync(process.execPath, [bin, "setup", "--no-start", "--network", "--mode", "merchant", "--dir", dir], { encoding: "utf8", env: { ...process.env, NETWORK_DIR: fresh() } });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  assert.match(setup(), /selling: on\..*\.env\.card-payments/);
  writeFileSync(path.join(dir, ".env.card-payments"), "STRIPE_SECRET_KEY=sk_test_example\n");
  assert.doesNotMatch(setup(), /To take their cards/);
  const env = readFileSync(path.join(dir, ".env"), "utf8");
  assert.match(env, /^CUSTOMER_PAYMENTS_URL=http:\/\/card-payments:8095$/m);
  assert.doesNotMatch(env, /sk_test_example/);
});

test("setup and doctor say when nobody can sign in, and not on sample data", () => {
  // Each instance's own .env decides, whatever the tests themselves are run with.
  const { MOCK_ONLY: _ours, ...env } = process.env;
  const spoken = (dir, ...args) => spawnSync(process.execPath, [bin, ...args, "--dir", dir], { encoding: "utf8", env: { ...env, NETWORK_DIR: dir } }).stdout;
  const [live, sample] = [fresh(), fresh()];
  assert.match(spoken(live, "setup", "--no-start", "--network"), /sign-in: no sign-in service is connected, so nobody can sign in/);
  assert.match(spoken(live, "doctor"), /sign-in.*no sign-in service is connected/);
  assert.doesNotMatch(spoken(sample, "setup", "--no-start"), /no sign-in service/);
  assert.doesNotMatch(spoken(sample, "doctor"), /no sign-in service/);
});

test("--mode owner closes open sign-up to invitations, unless sign-up is named too", () => {
  const dir = fresh();
  assert.equal(run(dir, "--mode", "owner").status, 0);
  assert.deepEqual([config(dir).payments.mode, config(dir).auth.signUp, config(dir).surfaces.app], ["owner", "invite", true]);

  const closed = fresh();
  assert.equal(run(closed, "--mode", "owner", "--sign-up", "closed").status, 0);
  assert.equal(config(closed).auth.signUp, "closed");
});

test("open sign-up is refused for an owner, and for anyone with Studio off", () => {
  const owner = run(fresh(), "--mode", "owner", "--sign-up", "open");
  assert.equal(owner.status, 3);
  assert.match(said(owner).error, /spend your money/);
  const portal = run(fresh(), "--preset", "headless", "--mode", "merchant", "--sign-up", "open");
  assert.equal(portal.status, 3);
  assert.match(said(portal).error, /Studio off/);
});

test("--mode changes an existing config and says so", () => {
  const dir = fresh();
  assert.equal(run(dir).status, 0);
  assert.deepEqual([said(run(dir, "--mode", "merchant")).config, config(dir).payments.mode], ["updated (mode)", "merchant"]);
  assert.equal(said(run(dir)).config, "kept");
});

test("a mode that is neither is refused", () => {
  const result = run(fresh(), "--mode", "reseller");
  assert.equal(result.status, 2);
  assert.match(said(result).error, /expected owner or merchant/);
});
