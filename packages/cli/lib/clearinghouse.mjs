// What `livepeer clearinghouse` works out and reads: how much ETH a clearinghouse needs, what its wallet holds, and
// what it tells the console while it sets one up. Nothing here opens a wallet: livepeer/node's own `livepeer-chain`
// does that, in a container (packages/cli/bin/livepeer.mjs).
import { createHmac } from "node:crypto";

/** Arbitrum's own public RPC. It promises no uptime and limits how often it is asked, so `--rpc-url` replaces it. */
export const PUBLIC_RPC = "https://arb1.arbitrum.io/rpc";
const ARBITRUM_ONE = 42161;
/** Chainlink's ETH / USD price on Arbitrum One, in hundred-millionths of a dollar. */
const ETH_USD_FEED = "0x639Fe6ab55C921f74e7fac1ee960C0B6293ba612";
const LATEST_ANSWER = "0x50d25bcd";

const WEI = 10n ** 18n;
/** Amounts are asked for in ten-thousandths of an ETH, rounded up, so what someone types is short and enough. */
const STEP = WEI / 10_000n;

/**
 * The reserve an instance keeps on the network. An orchestrator can claim a hundredth of it and sizes its tickets to
 * fit, so that has to cover the dearest single job the signer pays for (`MaxBatchEV` in deploy/config/signer.toml).
 * 0.03 ETH is too little for that and 0.035 ETH is enough (docs/engine-requests.md, R12); this leaves room. Raise the
 * two together. It is only paid from once the deposit runs out.
 */
export const RESERVE_WEI = (WEI * 5n) / 100n;
/** The least deposit worth having: a ticket pays out of it, so it has to cover one with room to spare. */
const LEAST_DEPOSIT_WEI = (WEI * 2n) / 1000n;
/** Kept in the wallet for network fees. Setting ETH aside costs a hundredth of this. */
export const FEES_WEI = (WEI * 5n) / 10_000n;

const roundUp = (wei) => ((wei + STEP - 1n) / STEP) * STEP;
const atLeastZero = (wei) => (wei > 0n ? wei : 0n);

/** ETH as people write it, to four places. Rounded down, so nobody is told they have more than they do. */
export const eth = (wei) => {
  const steps = wei / STEP;
  return `${steps / 10_000n}.${String(steps % 10_000n).padStart(4, "0")}`;
};

/** Dollars of ETH in wei, at a price in hundred-millionths of a dollar. */
export const weiOf = (usd, price) => (BigInt(Math.round(usd * 100)) * 1_000_000n * WEI) / price;
export const usdOf = (wei, price) => Number((wei * price) / WEI) / 1e8;

/**
 * What a wallet still needs before jobs can be paid for up to `limitUsd`, given what it holds and has already set
 * aside. `send` is what is missing from the wallet itself, and `deposit` and `reserve` are what to set aside from it.
 */
export function funding({ limitUsd, price, balance, deposit, reserve }) {
  const wanted = roundUp(weiOf(limitUsd, price));
  const needDeposit = atLeastZero((wanted > LEAST_DEPOSIT_WEI ? wanted : LEAST_DEPOSIT_WEI) - deposit);
  const needReserve = atLeastZero(RESERVE_WEI - reserve);
  const setAside = needDeposit + needReserve;
  const send = setAside === 0n ? 0n : atLeastZero(setAside + FEES_WEI - balance);
  return { deposit: needDeposit, reserve: needReserve, send: roundUp(send) };
}

/**
 * How to split what arrived. The reserve is filled first, since no job runs without it, and the rest is the deposit. An
 * exchange takes its fee from what is sent, so a deposit within a tenth of what was asked for is enough. Null while
 * there is too little.
 */
export function split({ need, balance }) {
  const forDeposit = balance - FEES_WEI - need.reserve;
  return forDeposit >= (need.deposit * 9n) / 10n && forDeposit >= 0n ? { reserve: need.reserve, deposit: forDeposit < need.deposit ? forDeposit : need.deposit } : null;
}

/**
 * How to set aside what someone added since. The reserve is topped up first: taking ETH back empties it, and no job
 * runs without it. `short` is what is missing before that can be done, and 0 when nothing is.
 */
export function topUp({ balance, reserve }) {
  const spare = atLeastZero(balance - FEES_WEI);
  const needReserve = atLeastZero(RESERVE_WEI - reserve);
  const least = needReserve > 0n ? needReserve + LEAST_DEPOSIT_WEI : 0n;
  return { reserve: needReserve, deposit: atLeastZero(spare - needReserve), short: roundUp(atLeastZero(least - spare)) };
}

/** A round of the network, in milliseconds: 6377 of Ethereum's blocks, one every 12 seconds. */
const ROUND_MS = 6377 * 12_000;
/** When ETH asked for back can be taken, at the latest: some of the round that is running has already passed. */
export const readyAt = (roundsLeft, now = Date.now()) => new Date(now + Number(roundsLeft) * ROUND_MS);

async function ask(url, method, params) {
  let response;
  // The public RPC turns away someone who asks too often, for a moment.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    try {
      response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(15_000) });
    } catch {
      continue;
    }
    if (response.status !== 429 && response.status < 500) break;
  }
  const answer = response?.ok ? await response.json().catch(() => null) : null;
  // An RPC address often has its owner's key in it, so an error never repeats it.
  if (typeof answer?.result !== "string") throw new Error(`the Arbitrum One RPC didn't answer ${method}${response ? ` (HTTP ${response.status})` : ""}`);
  return answer.result;
}

/** Whether an RPC address is Arbitrum One's. A wallet on another network would be waited on for ever. */
export const isArbitrumOne = async (url) => Number(await ask(url, "eth_chainId", [])) === ARBITRUM_ONE;
export const balanceOf = async (url, address) => BigInt(await ask(url, "eth_getBalance", [address, "latest"]));
export async function ethPrice(url) {
  const price = BigInt(await ask(url, "eth_call", [{ to: ETH_USD_FEED, data: LATEST_ANSWER }, "latest"]));
  if (price <= 0n) throw new Error("the price of ETH couldn't be read");
  return price;
}

/** What the signature on a report covers. The app checks the same words (apps/web/lib/operator/clearinghouse-setup.ts). */
export const reportMessage = (at, body) => `clearinghouse-setup.v1:${at}.${body}`;

/**
 * Tells the console where setup has got to (`{ setup }`), or that ETH is being taken back (`{ taking_back }`), signed with the instance's SESSION_SECRET. The page only shows it, so a
 * report that can't be delivered, as while the app restarts, never stops the work.
 */
export async function report({ url, secret, about, now = Date.now() }) {
  if (!secret) return false;
  const body = JSON.stringify(about);
  const at = String(Math.floor(now / 1000));
  const signature = createHmac("sha256", secret).update(reportMessage(at, body)).digest("base64url");
  try {
    const response = await fetch(new URL("/api/setup/clearinghouse", url), { method: "POST", headers: { "content-type": "application/json", "x-livepeer-at": at, "x-livepeer-signature": signature }, body, signal: AbortSignal.timeout(5000) });
    return response.ok;
  } catch {
    return false;
  }
}
