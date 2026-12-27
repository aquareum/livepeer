import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { FEES_WEI, RESERVE_WEI, addressOf, eth, readyAt, toSetAside } from "../lib/clearinghouse.mjs";
import { look } from "../lib/set-aside.mjs";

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
function wallet({ balance, reserve = 0n, on = () => true }) {
  const asked = [];
  const chain = async (args) => {
    asked.push(args);
    return args[1] === "get" ? { deposit_wei: "0", reserve_wei: String(reserve), withdraw_round: "0" } : {};
  };
  return { asked, look: () => look({ chain, address: `0x${"ab".repeat(20)}`, balance: async () => balance, folder: "/w", on }) };
}

test("ETH that arrives is set aside in one transaction, to the wallet's own account and nowhere else", async () => {
  const { asked, look: once } = wallet({ balance: ETH / 5n + FEES_WEI });
  assert.equal(await once(), ETH / 5n);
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
