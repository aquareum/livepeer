import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { FEES_WEI, RESERVE_WEI, addressOf, eth, readyAt, toSetAside } from "../lib/clearinghouse.mjs";
import { looker, wanted } from "../lib/set-aside.mjs";

const bin = fileURLToPath(new URL("../bin/livepeer.mjs", import.meta.url));
const run = (dir, ...args) => spawnSync(process.execPath, [bin, ...args, "--dir", dir], { encoding: "utf8" });
const fresh = () => mkdtempSync(path.join(tmpdir(), "livepeer-clearinghouse-"));
const ETH = 10n ** 18n;

test("the reserve is filled before anything goes to jobs, and nothing moves until there is enough for both", () => {
  assert.equal(toSetAside({ balance: 0n, reserve: 0n }), null);
  assert.equal(toSetAside({ balance: RESERVE_WEI, reserve: 0n }), null);
  assert.deepEqual(toSetAside({ balance: ETH / 5n + FEES_WEI, reserve: 0n }), { reserve: RESERVE_WEI, deposit: ETH / 5n - RESERVE_WEI });
  assert.deepEqual(toSetAside({ balance: ETH / 10n + FEES_WEI, reserve: RESERVE_WEI }), { reserve: 0n, deposit: ETH / 10n });
});

test("what is kept back for fees is never set aside, nor an amount the fee would eat into", () => {
  assert.equal(toSetAside({ balance: FEES_WEI, reserve: RESERVE_WEI }), null);
  assert.equal(toSetAside({ balance: FEES_WEI + ETH / 10_000n, reserve: RESERVE_WEI }), null);
});

/** A wallet, and what was asked of the tool that opens it. */
function wallet({ balance, reserve = 0n, on = () => true, ...more }) {
  const { asked, look } = network({ balance, reserve, on, ...more });
  return { asked, look };
}

/** The same, on a network that does what it is asked. `has.want` is what the console says, and `has.now` the time. */
function network({ balance = 0n, deposit = 0n, reserve = 0n, on = () => true, want = "on", share = 0 }) {
  const asked = [];
  const has = { balance, deposit, reserve, withdrawRound: 0n, round: 100n, want, share, now: 0 };
  const act = {
    "ticketbroker get": () => ({ deposit_wei: String(has.deposit), reserve_wei: String(has.reserve), withdraw_round: String(has.withdrawRound) }),
    "round get": () => ({ current_round: String(has.round) }),
    "ticketbroker unlock": () => (has.withdrawRound = has.round + 2n),
    "ticketbroker cancel-unlock": () => (has.withdrawRound = 0n),
    "ticketbroker withdraw": () => {
      assert.ok(has.withdrawRound > 0n && has.withdrawRound <= has.round && has.deposit + has.reserve > 0n, "the network would refuse this");
      Object.assign(has, { balance: has.balance + has.deposit + has.reserve, deposit: 0n, reserve: 0n });
      // The contract keeps the round until ETH is set aside again.
    },
    "ticketbroker fund": (args) => {
      const [toDeposit, toReserve] = [BigInt(args[4]), BigInt(args[6])];
      Object.assign(has, { balance: has.balance - toDeposit - toReserve, deposit: has.deposit + toDeposit, reserve: has.reserve + toReserve, withdrawRound: 0n });
    },
  };
  const chain = async (args) => {
    asked.push(args);
    return act[args.slice(0, 2).join(" ")](args);
  };
  const look = looker({ chain, address: `0x${"ab".repeat(20)}`, balance: async () => has.balance, folder: "/w", on, wants: async () => has.want && { payments: has.want, share: has.share }, now: () => has.now });
  const sent = () => asked.filter((args) => args.includes("--submit")).map((args) => args[1]);
  return { asked, look, has, sent };
}

test("ETH that arrives is set aside in one transaction, to the wallet's own account and nowhere else", async () => {
  const { asked, look: once } = wallet({ balance: ETH / 5n + FEES_WEI });
  assert.equal(await once(), "0.2000 ETH set aside to pay for jobs");
  assert.deepEqual(asked.map((args) => args.slice(0, 2).join(" ")), ["ticketbroker get", "ticketbroker fund"]);
  assert.deepEqual(asked[1], ["ticketbroker", "fund", "--base-units", "--deposit", String(ETH / 5n - RESERVE_WEI), "--reserve", String(RESERVE_WEI), "--submit", "--keystore-file", "/w/keystore.json", "--keystore-password-file", "/w/keystore-password"]);
});

test("the wallet isn't opened while there is nothing to set aside, or once its owner has asked for it back", async () => {
  const empty = wallet({ balance: FEES_WEI });
  assert.equal(await empty.look(), null);
  assert.deepEqual(empty.asked, []);
  const off = wallet({ balance: ETH, on: () => false });
  assert.equal(await off.look(), null);
  assert.deepEqual(off.asked, []);
  // Turned off while it was looking.
  let times = 0;
  const late = wallet({ balance: ETH, on: () => (times += 1) === 1 });
  assert.equal(await late.look(), null);
  assert.deepEqual(late.asked.map((args) => args[1]), ["get"]);
});

test("all of it is asked for back, waited for and taken, and stays in the wallet until its owner starts again", async () => {
  const { look, has, sent } = network({ balance: FEES_WEI, deposit: ETH, reserve: ETH / 2n, want: "back" });
  await look();
  assert.deepEqual(sent(), ["unlock"]);
  await look();
  has.round += 1n;
  has.now += 600_000;
  assert.equal(await look(), null);
  has.round += 1n;
  has.now += 600_000;
  assert.equal(await look(), "1.5000 ETH is back in the wallet");
  has.now += 600_000;
  assert.equal(await look(), null);
  // Nor is it put in again while the console can't be asked.
  has.want = null;
  assert.equal(await look(), null);
  assert.deepEqual(sent(), ["unlock", "withdraw"]);
  has.want = "again";
  has.share = 333;
  await look();
  assert.deepEqual(sent(), ["unlock", "withdraw", "fund"]);
  assert.equal(has.reserve, ((ETH * 3n) / 2n) * 333n / 1000n);
  assert.equal(has.balance, FEES_WEI);
});

test("starting again before it is back calls it off, once", async () => {
  const { look, has, sent } = network({ balance: FEES_WEI, deposit: ETH, reserve: ETH, want: "back" });
  await look();
  has.want = "again";
  assert.equal(await look(), "payments started again");
  await look();
  // One made by hand later is its owner's.
  has.withdrawRound = 102n;
  await look();
  assert.deepEqual(sent(), ["unlock", "cancel-unlock"]);
  assert.equal(has.deposit, ETH);
});

test("ETH that arrives while it is on its way back, or while that can't be told, isn't set aside", async () => {
  const { look, has, sent } = network({ balance: ETH, deposit: ETH, reserve: ETH, want: "back" });
  await look();
  await look();
  has.want = null;
  await look();
  assert.deepEqual(sent(), ["unlock"]);
  // With nothing on its way back it is, as before the console was asked anything.
  const quiet = network({ balance: ETH, deposit: ETH, reserve: ETH, want: null });
  await quiet.look();
  assert.deepEqual(quiet.sent(), ["fund"]);
});

test("changing one's mind while it looks stops what it was about to do", async () => {
  const { has } = network({});
  for (const [first, then, held] of [["back", "again", { withdrawRound: 1n, deposit: ETH }], ["on", "back", { balance: ETH, deposit: ETH }]]) {
    const asked = [];
    let times = 0;
    const state = { ...has, ...held };
    const chain = async (args) => {
      asked.push(args[1]);
      return args[0] === "round" ? { current_round: "100" } : { deposit_wei: String(state.deposit), reserve_wei: "0", withdraw_round: String(state.withdrawRound) };
    };
    const look = looker({ chain, address: "0x", balance: async () => state.balance, folder: "/w", on: () => true, wants: async () => ({ payments: (times += 1) === 1 ? first : then, share: 0 }) });
    assert.equal(await look(), null);
    assert.ok(asked.every((name) => name === "get"));
  }
});

test("the console's answer is taken only when it is one of three words and a share", async (t) => {
  let answer;
  let status = 200;
  t.mock.method(globalThis, "fetch", async () => new Response(answer, { status }));
  const says = async (text) => {
    answer = text;
    return wanted("https://app.example");
  };
  assert.deepEqual(await wanted(undefined), { payments: "on" });
  assert.deepEqual(await says('{"payments":"back","reserve_share":0}'), { payments: "back", share: 0 });
  for (const bad of ["<html>", "null", "{}", '{"payments":"all"}', '{"payments":"again","reserve_share":1001}', '{"payments":"again","reserve_share":"9"}']) assert.equal(await says(bad), null, bad);
  status = 404;
  assert.equal(await says('{"payments":"back"}'), null);
});

test("ETH asked for back is promised for when the network must have let go of it", () => {
  assert.equal(readyAt(2n, 0).getTime(), 2 * 6377 * 12_000);
});

test("a wallet file that doesn't say its address isn't taken for one", () => {
  assert.equal(addressOf(JSON.stringify({ address: "ab".repeat(20) })), `0x${"ab".repeat(20)}`);
  assert.equal(addressOf("{}"), null);
  assert.equal(addressOf("not json"), null);
});

test("the console asks for the amounts that are set aside", () => {
  const source = readFileSync(new URL("../../api-client/src/operator/clearinghouse.ts", import.meta.url), "utf8");
  const said = (name) => Number(new RegExp(`${name} = ([\\d.]+);`).exec(source)?.[1]);
  assert.equal(said("CLEARINGHOUSE_RESERVE_ETH"), Number(eth(RESERVE_WEI)));
  assert.equal(said("CLEARINGHOUSE_FEES_ETH"), Number(eth(FEES_WEI)));
});

test("the console knows the most the signer pays for one job", () => {
  const source = readFileSync(new URL("../../api-client/src/operator/clearinghouse.ts", import.meta.url), "utf8");
  const signer = readFileSync(new URL("../../../deploy/config/signer.toml", import.meta.url), "utf8");
  const said = (name) => Number(new RegExp(`${name} = ([\\d.]+);`).exec(source)?.[1]);
  const set = (name) => Number(new RegExp(`^${name} = "(\\d+)"`, "m").exec(signer)?.[1]);
  assert.equal(said("SIGNER_MOST_ETH") * 1e18, set("MaxTicketEV"));
  assert.equal(said("SIGNER_MOST_ETH") * 1e18, set("MaxBatchEV"));
  assert.equal(said("SIGNER_MOST_USD"), set("MaxFixedPrice"));
});

test("it needs a person at a terminal, and only knows withdraw", () => {
  const dir = fresh();
  assert.match(run(dir, "clearinghouse").stderr, /needs a person at a terminal/);
  assert.match(run(dir, "clearinghouse", "empty").stderr, /unknown "clearinghouse empty"/);
});

test("setup without a person at a terminal makes no wallet, and says how to move to real jobs", () => {
  const dir = fresh();
  const { status, stdout } = run(dir, "setup", "--no-start");
  assert.equal(status, 0);
  assert.match(stdout, /data: samples\. To run real jobs, run in a terminal: \.\/livepeer clearinghouse/);
  assert.match(readFileSync(path.join(dir, ".env"), "utf8"), /^MOCK_ONLY=1$/m);
});

test("--domain goes into the config, for sign-in to be made with, and has to be a name", () => {
  const dir = fresh();
  assert.match(run(dir, "setup", "--no-start", "--domain", "https://video.example.com").stderr, /--domain is a name/);
  assert.equal(run(dir, "setup", "--no-start", "--identity", "--domain", "video.example.com").status, 0);
  const config = JSON.parse(readFileSync(path.join(dir, "instance.config.json"), "utf8"));
  assert.equal(config.domain, "video.example.com");
  assert.equal(config.auth.oidc.issuer, "https://video.example.com/identity/realms/livepeer");
});

test("an instance whose payments setup made starts them again with it", () => {
  const dir = fresh();
  const network = fresh();
  const again = (...args) => spawnSync(process.execPath, [bin, ...args, "--json", "--dir", dir], { encoding: "utf8", env: { ...process.env, NETWORK_DIR: network } });
  run(dir, "setup", "--no-start");
  const file = path.join(dir, ".env");
  writeFileSync(file, `${readFileSync(file, "utf8").replace(/^ENGINE_URL=.*$/m, "ENGINE_URL=http://engine:8080")}PAYER_ADDRESS=0x${"ab".repeat(20)}\n`);
  assert.ok(JSON.parse(again("setup", "--no-start").stdout).network);
  assert.equal(JSON.parse(again("setup", "--no-start", "--mock-only").stdout).network, undefined);
});

test("given its wallet as variables, the image refuses to start without all of it, and never repeats what it was given", () => {
  const start = fileURLToPath(new URL("../../../deploy/images/wallet/entrypoint.sh", import.meta.url));
  const { status, stdout, stderr } = spawnSync("sh", [start], { encoding: "utf8", env: { PATH: process.env.PATH, KEYSTORE_JSON_B64: "a-wallet", RPC_URL: "https://rpc.example/a-key" } });
  assert.equal(status, 64);
  assert.equal(stdout + stderr, "livepeer-wallet: KEYSTORE_PASSWORD is not set\n");
});
