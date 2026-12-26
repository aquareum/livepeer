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

/** What `livepeer clearinghouse` keeps in reserve, and leaves in the wallet for fees (packages/cli/lib/clearinghouse.mjs). */
export const CLEARINGHOUSE_RESERVE_ETH = 0.12;
export const CLEARINGHOUSE_FEES_ETH = 0.0005;

async function call(to: string, data: string): Promise<string> {
  const response = await fetch(PUBLIC_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  const { result } = (await response.json()) as { result?: unknown };
  if (typeof result !== "string" || !/^0x([0-9a-f]{64})+$/i.test(result)) throw new Error("Arbitrum One didn't answer");
  return result;
}

const word = (data: string, n: number) => BigInt(`0x${data.slice(2 + n * 64, 2 + (n + 1) * 64)}`);

/** Dollars for one ETH. */
export async function readEthPrice(): Promise<number> {
  const price = Number(word(await call(ETH_USD_FEED, LATEST_ANSWER), 0)) / 1e8;
  if (!(price > 0 && price < 1e7)) throw new Error("the price of ETH couldn't be read");
  return price;
}

/** What a wallet has set aside to pay for jobs. */
export async function readClearinghouseFunds(address: string): Promise<ClearinghouseFunds> {
  if (!/^0x[0-9a-f]{40}$/i.test(address)) throw new Error("not a wallet address");
  const [price, held] = await Promise.all([readEthPrice(), call(TICKET_BROKER, `${GET_SENDER_INFO}${address.slice(2).toLowerCase().padStart(64, "0")}`)]);
  // The answer is the deposit, the round it may be taken back in, the reserve, and what was claimed of it this round.
  const amount = (wei: bigint) => {
    const eth = Number(wei / 10n ** 14n) / 10_000;
    return { eth: eth.toFixed(4), usd: Math.round(eth * price) };
  };
  return { deposit: amount(word(held, 0)), reserve: amount(word(held, 2)) };
}
