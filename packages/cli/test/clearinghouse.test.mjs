import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { FEES_WEI, RESERVE_WEI, eth, funding, readyAt, report, reportMessage, split, topUp, usdOf, weiOf } from "../lib/clearinghouse.mjs";

const bin = fileURLToPath(new URL("../bin/livepeer.mjs", import.meta.url));
const run = (dir, ...args) => spawnSync(process.execPath, [bin, ...args, "--dir", dir], { encoding: "utf8" });
const fresh = () => mkdtempSync(path.join(tmpdir(), "livepeer-clearinghouse-"));

/** $2,000 for one ETH, as the price feed says it. */
const PRICE = 2000n * 10n ** 8n;
const ETH = 10n ** 18n;
const none = { balance: 0n, deposit: 0n, reserve: 0n };

test("a limit takes what jobs may spend, the reserve and a little for fees", () => {
  const need = funding({ limitUsd: 50, price: PRICE, ...none });
  assert.deepEqual([eth(need.deposit), eth(need.reserve), eth(need.send)], ["0.0250", "0.1200", "0.1455"]);
  assert.equal(usdOf(weiOf(50, PRICE), PRICE), 50);
});

test("what the wallet holds and what is already set aside is not asked for again", () => {
  assert.equal(eth(funding({ limitUsd: 50, price: PRICE, balance: ETH / 10n, deposit: 0n, reserve: 0n }).send), "0.0455");
  assert.equal(funding({ limitUsd: 50, price: PRICE, balance: 0n, deposit: ETH, reserve: RESERVE_WEI }).send, 0n);
  assert.equal(funding({ limitUsd: 50, price: PRICE, balance: ETH, ...{ deposit: 0n, reserve: 0n } }).send, 0n);
});

test("what arrives fills the reserve first, and an exchange's fee doesn't hold it up", () => {
  const need = funding({ limitUsd: 50, price: PRICE, ...none });
  assert.deepEqual(split({ need, balance: need.send }), { reserve: need.reserve, deposit: need.deposit });
  // A little short: the deposit takes the difference.
  assert.deepEqual(split({ need, balance: need.send - ETH / 1000n }), { reserve: need.reserve, deposit: need.deposit - ETH / 1000n });
  assert.equal(split({ need, balance: need.send - ETH / 100n }), null);
  // More than was asked for stays in the wallet until someone says otherwise.
  assert.equal(split({ need, balance: ETH }).deposit, need.deposit);
});

test("adding ETH later fills a reserve that was taken back before anything goes to jobs", () => {
  assert.deepEqual(topUp({ balance: ETH / 10n + FEES_WEI, reserve: RESERVE_WEI }), { reserve: 0n, deposit: ETH / 10n, short: 0n });
  assert.deepEqual(topUp({ balance: ETH / 5n + FEES_WEI, reserve: 0n }), { reserve: RESERVE_WEI, deposit: ETH / 5n - RESERVE_WEI, short: 0n });
  assert.equal(eth(topUp({ balance: ETH / 10n + FEES_WEI, reserve: 0n }).short), "0.0220");
  assert.equal(topUp({ balance: 0n, reserve: RESERVE_WEI }).short, 0n);
});

test("ETH asked for back is promised for when the network must have let go of it", () => {
  assert.equal(readyAt(2n, 0).getTime(), 2 * 6377 * 12_000);
});

test("the console's page says the same amounts as the command", () => {
  const source = readFileSync(new URL("../../api-client/src/operator/clearinghouse.ts", import.meta.url), "utf8");
  const said = (name) => Number(new RegExp(`${name} = ([\\d.]+);`).exec(source)?.[1]);
  assert.equal(said("CLEARINGHOUSE_RESERVE_ETH"), Number(eth(RESERVE_WEI)));
  assert.equal(said("CLEARINGHOUSE_FEES_ETH"), Number(eth(FEES_WEI)));
});

test("a report is signed over when it was made and every word of it, and failing to arrive is not an error", async () => {
  const got = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      got.push({ at: request.headers["x-livepeer-at"], signature: request.headers["x-livepeer-signature"], url: request.url, body });
      response.writeHead(204).end();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  assert.equal(await report({ url, secret: "s".repeat(32), about: { taking_back: null }, now: 5_000 }), true);
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  assert.deepEqual(got, [{ at: "5", url: "/api/setup/clearinghouse", body: '{"taking_back":null}', signature: createHmac("sha256", "s".repeat(32)).update(reportMessage("5", '{"taking_back":null}')).digest("base64url") }]);
  assert.equal(await report({ url, secret: "s".repeat(32), about: { taking_back: null } }), false);
  assert.equal(await report({ url, secret: undefined, about: { taking_back: null } }), false);
});

test("it needs a person at a terminal, and only knows withdraw", () => {
  const dir = fresh();
  assert.match(run(dir, "clearinghouse", "--limit", "50").stderr, /needs a person at a terminal/);
  assert.match(run(dir, "clearinghouse", "empty").stderr, /unknown "clearinghouse empty"/);
});
