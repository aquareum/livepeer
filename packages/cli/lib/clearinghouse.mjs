// What the wallet that pays for jobs needs and holds. `livepeer` and the program that sets its ETH aside
// (lib/set-aside.mjs) both use it. Nothing here opens the wallet: livepeer/node's own `livepeer-chain` does that, and
// `chain` below is a way to run it that answers with its last record.

/** Arbitrum's own public RPC. It promises no uptime and limits how often it is asked, so `--rpc-url` replaces it. */
export const PUBLIC_RPC = "https://arb1.arbitrum.io/rpc";
const ARBITRUM_ONE = 42161;

const WEI = 10n ** 18n;
/** Amounts are shown in ten-thousandths of an ETH. */
const STEP = WEI / 10_000n;

/**
 * The reserve an instance keeps on the network. An orchestrator can claim a hundredth of it and sizes its tickets to
 * fit, so this decides the dearest single job an instance can pay for: about $0.65 (docs/clearinghouse-setup.md). The
 * signer itself allows more. It is only paid from once the deposit runs out.
 */
export const RESERVE_WEI = (WEI * 5n) / 100n;
/** The least deposit worth having: a ticket pays out of it, so it has to cover one with room to spare. */
const LEAST_DEPOSIT_WEI = (WEI * 2n) / 1000n;
/** Kept in the wallet for network fees. Setting ETH aside costs a hundredth of this. */
export const FEES_WEI = (WEI * 5n) / 10_000n;

const atLeastZero = (wei) => (wei > 0n ? wei : 0n);

/** ETH as people write it, to four places. Rounded down, so nobody is told they have more than they do. */
export const eth = (wei) => {
  const steps = wei / STEP;
  return `${steps / 10_000n}.${String(steps % 10_000n).padStart(4, "0")}`;
};

/** The least worth setting aside: under this the network's fee would be a good part of it. */
const LEAST_WEI = (WEI * 5n) / 10_000n;

/**
 * How to set aside what is in the wallet. The reserve is filled first, since no job runs without it, and the rest is the
 * deposit that jobs are paid from. Null while there is too little to be any use. `share` is for ETH that was taken back and
 * is put in again: how much of it was the reserve, in thousandths, so that jobs can be as dear as they could before.
 */
export function toSetAside({ balance, reserve, share = 0 }) {
  const spare = atLeastZero(balance - FEES_WEI);
  const least = atLeastZero(RESERVE_WEI - reserve);
  if (spare < (least > 0n ? least + LEAST_DEPOSIT_WEI : LEAST_WEI)) return null;
  const asBefore = (spare * BigInt(share)) / 1000n;
  const most = spare - LEAST_DEPOSIT_WEI;
  const more = asBefore > most ? most : asBefore;
  const toReserve = more > least ? more : least;
  return { reserve: toReserve, deposit: spare - toReserve };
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

/** The wallet's file and password, as `livepeer-chain` takes them. */
export const walletFlags = (folder, name = "keystore.json", password = "keystore-password") => ["--keystore-file", `${folder}/${name}`, "--keystore-password-file", `${folder}/${password}`];

/** The address a wallet file is for, or null when it doesn't say. */
export function addressOf(text) {
  try {
    const { address } = JSON.parse(text);
    return /^(0x)?[0-9a-f]{40}$/i.test(address) ? `0x${address.replace(/^0x/i, "")}` : null;
  } catch {
    return null;
  }
}

/** What a wallet has set aside on the network, and the round it may be taken back in: 0 unless that was asked for. */
export async function escrowOf(chain, address) {
  const held = await chain(["ticketbroker", "get", "--account", address], { online: true });
  return { deposit: BigInt(held.deposit_wei), reserve: BigInt(held.reserve_wei), withdrawRound: BigInt(held.withdraw_round) };
}

/** The round the network is in. */
export const roundNow = async (chain) => BigInt((await chain(["round", "get"], { online: true })).current_round);

/** What the file beside the wallet says while its ETH may be set aside. Taking ETH back writes anything else. */
export const SETTING_ASIDE = "on";
