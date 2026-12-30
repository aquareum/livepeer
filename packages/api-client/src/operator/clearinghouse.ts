import type { ClearinghouseFunds } from "./types";

/**
 * What the console reads of a self-hosted clearinghouse's wallet: public figures on Arbitrum One, asked of its public
 * RPC with nothing but the wallet's public address. The engine's wallet report needs a clearinghouse admin key, which
 * reads and changes far more than this.
 */
const PUBLIC_RPC = "https://arb1.arbitrum.io/rpc";
/** Chainlink's ETH / USD price, in hundred-millionths of a dollar. */
const ETH_USD_FEED = "0x639Fe6ab55C921f74e7fac1ee960C0B6293ba612";
const LATEST_ANSWER = "0x50d25bcd";
/** Livepeer's TicketBroker, which holds what payers set aside. */
const TICKET_BROKER = "0xa8bB618B1520E284046F3dFc448851A1Ff26e41B";
const GET_SENDER_INFO = "0xe1a589da";

/** Livepeer's RoundsManager. The network counts in rounds how long ETH that was asked for back is held. */
const ROUNDS_MANAGER = "0xdd6f56DcC28D3F5f27084381fE8Df634985cc39f";
const CURRENT_ROUND = "0x8a19c8bc";
/** A round, in milliseconds: 6377 of Ethereum's blocks, one every 12 seconds. */
const ROUND_MS = 6377 * 12_000;

/** What is kept in reserve, and left in the wallet for fees (packages/cli/lib/clearinghouse.mjs). */
export const CLEARINGHOUSE_RESERVE_ETH = 0.05;
export const CLEARINGHOUSE_FEES_ETH = 0.0005;
/** The least ETH that can be bought by card at once, in US dollars. It is MoonPay's. */
export const LEAST_CARD_USD = 20;

/** How many times a job's price an orchestrator wants to see in reserve before it takes the job (docs/clearinghouse-setup.md). */
const RESERVE_PER_JOB = 120;

/** The most the signer pays for one job, whatever is in reserve (deploy/config/signer.toml). */
export const SIGNER_MOST_ETH = 0.01;
export const SIGNER_MOST_USD = 20;

/** The most expensive job a wallet can pay for with this much in reserve, in dollars. Rounded down, so that nobody is told it can pay for more than it can. */
export function largestJobUsd(reserve: bigint, ethUsd: number): number {
  const most = Math.min((Number(reserve) / 1e18 / RESERVE_PER_JOB) * ethUsd, SIGNER_MOST_ETH * ethUsd, SIGNER_MOST_USD);
  const steps = most < 1 ? 100 : most < 10 ? 10 : 1;
  return Math.floor(most * steps) / steps;
}

/** Which RPC to ask: the instance's own, or Arbitrum's public one. An address may have its owner's key in it, so no error repeats it. */
export interface ArbitrumRpc {
  rpc?: string;
}

async function ask(method: string, params: unknown[], { rpc = PUBLIC_RPC }: ArbitrumRpc): Promise<string> {
  const response = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  const { result } = ((await response?.json().catch(() => null)) ?? {}) as { result?: unknown };
  if (typeof result !== "string" || !/^0x[0-9a-f]+$/i.test(result)) throw new Error("Arbitrum One didn't answer");
  return result;
}

const call = (to: string, data: string, rpc: ArbitrumRpc) => ask("eth_call", [{ to, data }, "latest"], rpc);
const word = (data: string, n: number) => {
  const at = data.slice(2 + n * 64, 2 + (n + 1) * 64);
  if (at.length !== 64) throw new Error("Arbitrum One didn't answer");
  return BigInt(`0x${at}`);
};

/** Dollars for one ETH. */
export async function readEthPrice(rpc: ArbitrumRpc = {}): Promise<number> {
  const price = Number(word(await call(ETH_USD_FEED, LATEST_ANSWER, rpc), 0)) / 1e8;
  if (!(price > 0 && price < 1e7)) throw new Error("the price of ETH couldn't be read");
  return price;
}

/** What a wallet has and has set aside, in wei. */
export interface ClearinghouseWallet {
  /** In the wallet itself, not set aside. */
  balance: bigint;
  /** Set aside for jobs. */
  deposit: bigint;
  reserve: bigint;
  /** When what is set aside can be taken back, at the latest. Null unless its owner has asked for that. */
  returns_at: string | null;
}

export async function readClearinghouseWallet(address: string, rpc: ArbitrumRpc = {}, now = Date.now()): Promise<ClearinghouseWallet> {
  if (!/^0x[0-9a-f]{40}$/i.test(address)) throw new Error("not a wallet address");
  const [balance, held] = await Promise.all([ask("eth_getBalance", [address, "latest"], rpc), call(TICKET_BROKER, `${GET_SENDER_INFO}${address.slice(2).toLowerCase().padStart(64, "0")}`, rpc)]);
  // The answer is the deposit, the round it may be taken back in, the reserve, and what was claimed of it this round.
  const [deposit, reserve] = [word(held, 0), word(held, 2)];
  // The contract keeps the round after everything has been taken back, until ETH is set aside again.
  const round = deposit + reserve === 0n ? 0n : word(held, 1);
  const left = round === 0n ? null : round - word(await call(ROUNDS_MANAGER, CURRENT_ROUND, rpc), 0);
  return { balance: BigInt(balance), deposit, reserve, returns_at: left === null ? null : new Date(now + Math.max(0, Number(left)) * ROUND_MS).toISOString() };
}

/** ETH to four places, rounded down, so nobody is told they have more than they do. */
export const ethOf = (wei: bigint): string => {
  const steps = wei / 10n ** 14n;
  return `${steps / 10_000n}.${String(steps % 10_000n).padStart(4, "0")}`;
};

/** What a wallet has set aside to pay for jobs. */
export async function readClearinghouseFunds(address: string, rpc: ArbitrumRpc = {}): Promise<ClearinghouseFunds> {
  const [price, { deposit, reserve }] = await Promise.all([readEthPrice(rpc), readClearinghouseWallet(address, rpc)]);
  const amount = (wei: bigint) => ({ eth: ethOf(wei), usd: Math.round((Number(wei) / 1e18) * price) });
  return { deposit: amount(deposit), reserve: amount(reserve) };
}
