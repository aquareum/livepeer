import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { askForKey, askStripe, kindOfKey, writeKey } from "../lib/cards.mjs";

const TEST_KEY = "sk_test_abcdefghij0123";
const LIVE_KEY = "rk_live_abcdefghij0123";
const bin = fileURLToPath(new URL("../bin/livepeer.mjs", import.meta.url));
const fresh = () => mkdtempSync(path.join(tmpdir(), "livepeer-cards-"));
const stripe = (status) => async () => new Response("{}", { status });

/** Someone at a terminal, who gives these answers in turn. */
function person(keys, answers, change = {}) {
  const said = [];
  const terminal = { secret: async () => keys.shift() ?? "", ask: async () => answers.shift() ?? "" };
  return { said, asked: askForKey({ terminal, say: (message) => said.push(message), sells: false, reachable: true, ask: stripe(200), ...change }) };
}

test("a key is known by its kind, and a wrong one is named without being said back", () => {
  assert.deepEqual([kindOfKey(TEST_KEY), kindOfKey(LIVE_KEY)], [{ kind: "test" }, { kind: "live" }]);
  assert.match(kindOfKey("pk_test_abcdefghij0123").problem, /publishable/);
  assert.match(kindOfKey("whsec_abcdefghij").problem, /webhook/);
  assert.doesNotMatch(kindOfKey("hunter2hunter2").problem, /hunter2/);
});

test("Stripe is asked whether it takes the key, and lets it make a webhook", async () => {
  assert.equal(await askStripe(TEST_KEY, stripe(200)), null);
  assert.match(await askStripe(TEST_KEY, stripe(401)), /doesn't know that key/);
  assert.match(await askStripe(TEST_KEY, stripe(403)), /Webhook Endpoints/);
  assert.match(await askStripe(TEST_KEY, async () => Promise.reject(new TypeError("fetch failed"))), /couldn't be reached/);
});

test("the key is asked for again until it is right, and nothing starts without a yes", async () => {
  const { said, asked } = person(["pk_test_abcdefghij0123", TEST_KEY], ["y"]);
  assert.deepEqual(await asked, { key: TEST_KEY, kind: "test" });
  assert.match(said.join("\n"), /spent on real jobs/);
  assert.doesNotMatch(said.join("\n"), new RegExp(TEST_KEY));
  assert.equal(await person([TEST_KEY], [""]).asked, null);
  assert.equal(await person([""], []).asked, null);
  const live = person([LIVE_KEY], ["yes"], { reachable: false });
  assert.equal((await live.asked).kind, "live");
  assert.match(live.said.join("\n"), /real money from people's cards[\s\S]*no domain/);
});

test("the key goes in a file only its owner can read, in place of the last one, and the rest of it stays", () => {
  const file = path.join(fresh(), ".env.card-payments");
  writeFileSync(file, "STRIPE_SECRET_KEY=sk_test_old\nSTRIPE_WEBHOOK_SECRET=whsec_old\nTEST_PAYMENTS_ADD_FUNDS=1\nCARD_PAYMENT_MIN_USD=10\n", { mode: 0o644 });
  writeKey(file, LIVE_KEY);
  assert.equal(readFileSync(file, "utf8"), `STRIPE_SECRET_KEY=${LIVE_KEY}\nTAKE_REAL_PAYMENTS=1\nCARD_PAYMENT_MIN_USD=10\n`);
  assert.equal(statSync(file).mode & 0o777, 0o600);
});

test("a script can't give the key, and is told what it can do", () => {
  const dir = fresh();
  const cards = (...args) => spawnSync(process.execPath, [bin, "cards", ...args, "--dir", dir, "--json"], { encoding: "utf8" });
  assert.match(cards().stdout, /no instance here yet/);
  writeFileSync(path.join(dir, ".env"), "ENGINE_ADMIN_TOKEN=\n");
  writeFileSync(path.join(dir, "instance.config.json"), "{}");
  assert.match(cards().stdout, /needs a person at a terminal/);
  assert.match(cards("status").stdout, /aren't set up here/);
  assert.equal(cards("stop").status, 2);
});
