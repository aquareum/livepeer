import "server-only";

import { CLEARINGHOUSE_FEES_ETH, CLEARINGHOUSE_RESERVE_ETH, ethOf, largestJobUsd, readClearinghouseWallet, readEthPrice, spendStanding, type ArbitrumRpc, type ClearinghouseSetup, type ClearinghouseTakingBack, type ClearinghouseWallet, type SpendStanding } from "@livepeer/api-client";
import { modeOf, type InstanceConfig } from "@livepeer/config";
import { eq, schema, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { env } from "../env";
import { paymentProvider } from "./client";

/** What an owner chose when they set up payments, and whether that is done. The rest is read from the wallet each time. */
interface ClearinghouseRecord {
  /** What jobs may spend to start with, in US dollars. */
  limit_usd: number;
  /** What that was in ETH when it was chosen, so the amount to send doesn't move with the price while someone sends it. */
  deposit_eth: string;
  done: boolean;
}

/** What the first version of this kept: how far the command it followed had got. */
interface EarlierRecord {
  setup: { step: string; limit_usd: number } | null;
}

/** An earlier record counts when its setup was finished, and otherwise an amount is asked for again. */
function recordOf(kept: ClearinghouseRecord | EarlierRecord | undefined): ClearinghouseRecord | null {
  if (!kept) return null;
  if ("deposit_eth" in kept) return kept;
  return kept.setup?.step === "ready" ? { limit_usd: kept.setup.limit_usd, deposit_eth: "0.0000", done: true } : null;
}

const { instanceSettings } = schema;
const ROW = "clearinghouse";

const store = storeOver((db: Database) => ({
  async read(): Promise<ClearinghouseRecord | null> {
    const [row] = await db.select().from(instanceSettings).where(eq(instanceSettings.id, ROW));
    return recordOf(row?.settings as ClearinghouseRecord | EarlierRecord | undefined);
  },
  async save(record: ClearinghouseRecord): Promise<void> {
    const values = { settings: record, updatedAt: new Date() };
    await db.insert(instanceSettings).values({ id: ROW, ...values }).onConflictDoUpdate({ target: instanceSettings.id, set: values });
  },
}));

/** Whether this is the bundle, where `./livepeer` runs on the same server. The command can't reach any other host. */
const bundled = () => env("LIVEPEER_BUNDLE") === "1";
/** Whether this instance is on sample data, whatever it is connected to. */
export const mockOnly = (): boolean => env("MOCK_ONLY") === "1" || env("MOCK_ONLY") === "true";
/** The wallet `./livepeer` made or was given, which the bundle's signer pays from. */
const payer = (): string | null => {
  const address = env("PAYER_ADDRESS") ?? "";
  return /^0x[0-9a-f]{40}$/i.test(address) ? address : null;
};
/** Which RPC the wallet's public figures are read through. */
export const arbitrum = (): ArbitrumRpc => {
  const rpc = env("ARBITRUM_RPC_URL");
  return rpc ? { rpc } : {};
};

const weiOf = (eth: string | number) => BigInt(Math.round(Number(eth) * 10_000)) * 10n ** 14n;
const RESERVE = weiOf(CLEARINGHOUSE_RESERVE_ETH);
const FEES = weiOf(CLEARINGHOUSE_FEES_ETH);
/** The least deposit worth having (packages/cli/lib/clearinghouse.mjs). */
const LEAST_DEPOSIT_ETH = 0.002;
const over = (wei: bigint) => (wei > 0n ? wei : 0n);

/**
 * How long what a wallet has is kept. Only one that pays for jobs is kept long. Pages and routes each keep their own, so one
 * of them may still have the wallet as it was before the ETH was set aside when another has found that it is.
 */
const KEPT_MS = { changing: 4000, paying: 60_000 };
let kept: { address: string; at: number; paying: boolean; wallet: Promise<ClearinghouseWallet> } | null = null;

/** What the wallet has. Null when it can't be read, which is tried again the next time. */
async function keptWallet(address: string, done: boolean, now: number): Promise<ClearinghouseWallet | null> {
  const ms = done && kept?.paying ? KEPT_MS.paying : KEPT_MS.changing;
  if (!kept || kept.address !== address || now - kept.at >= ms) kept = { address, at: now, paying: false, wallet: readClearinghouseWallet(address, arbitrum(), now) };
  const entry = kept;
  try {
    const wallet = await entry.wallet;
    entry.paying = takingBack(wallet) === null;
    return wallet;
  } catch {
    if (kept === entry) kept = null;
    return null;
  }
}

/** Whether what is set aside covers what was chosen. An exchange takes its fee from what is sent, so within a tenth is enough. */
const covers = ({ deposit_eth }: ClearinghouseRecord, { deposit, reserve }: ClearinghouseWallet) => deposit * 10n >= weiOf(deposit_eth) * 9n && reserve >= RESERVE;

async function progress(record: ClearinghouseRecord, address: string, wallet: ClearinghouseWallet | null): Promise<ClearinghouseSetup> {
  const at = { limit_usd: record.limit_usd, address, send_eth: null, send_usd: null, reserve_usd: null, arrived_eth: null };
  if (!wallet) return { step: "eth", ...at };
  const reserve = over(RESERVE - wallet.reserve);
  const short = over(over(weiOf(record.deposit_eth) - wallet.deposit) + reserve + FEES - wallet.balance);
  if (short * 10n <= weiOf(record.deposit_eth)) return { step: "starting", ...at };
  const price = await keptEthPrice();
  const usd = (wei: bigint) => (price === null ? null : Math.round((Number(wei) / 1e18) * price));
  const arrived = wallet.balance + wallet.deposit + wallet.reserve;
  // Rounded up, so that what someone types is enough.
  return { step: "eth", ...at, send_eth: ethOf(short + 10n ** 14n - 1n), send_usd: usd(short), reserve_usd: usd(reserve), arrived_eth: arrived >= 10n ** 14n ? ethOf(arrived) : null };
}

let finishing: Promise<boolean> | null = null;

/**
 * The money is there, so the engine is told how much of it may be spent: what the owner chose. It happens when the wallet is
 * next looked at, by whoever or whatever does, so that nobody has to keep the page open. The reference is always the same, so
 * the engine adds it once. False when the engine didn't take it, and it is tried again.
 */
function finish(record: ClearinghouseRecord): Promise<boolean> {
  finishing ??= (async () => {
    try {
      const { budgets, features } = await paymentProvider();
      const [grant] = await budgets.listGrants();
      if (!grant) throw new Error("the engine has no grant for this instance yet");
      const more = record.limit_usd - Number(grant.funded.amount);
      if (more > 0 && !features.fund_grants) throw new Error("the payment provider doesn't let this instance raise its grant");
      if (more > 0) await budgets.fundGrant(grant.id, { amount: more.toFixed(2), currency: "USD" }, "clearinghouse-setup-limit");
      await store().save({ ...record, done: true });
      return true;
    } catch (error) {
      console.error(`[funding] the spending limit wasn't set, and will be tried again: ${error instanceof Error ? error.message : "unknown"}`);
      return false;
    } finally {
      finishing = null;
    }
  })();
  return finishing;
}

function takingBack({ deposit, reserve, returns_at }: ClearinghouseWallet): ClearinghouseTakingBack | null {
  if (deposit + reserve === 0n) return { eth: null, ready_at: null };
  return returns_at ? { eth: ethOf(deposit + reserve), ready_at: returns_at } : null;
}

export interface OwnClearinghouse {
  /** Whether payments can be set up from here: the bundle, on an instance that doesn't sell, until they are. */
  open: boolean;
  /** Whether nothing pays for jobs until they are, so that there is no money to show. */
  unpaid: boolean;
  /** Whether this instance is on sample data, so the wallet has to be made on the server first. */
  sample: boolean;
  /** Where setting them up has got to. Null while no amount has been chosen. */
  setup: ClearinghouseSetup | null;
  /** The wallet that pays for this instance's jobs. Null while none does, or when setup didn't make it. */
  address: string | null;
  taking_back: ClearinghouseTakingBack | null;
}

const NONE: OwnClearinghouse = { open: false, unpaid: false, sample: false, setup: null, address: null, taking_back: null };

/** What there is to show of a clearinghouse of the instance's own. Callers must have checked the operator role first. */
export async function ownClearinghouse(config: InstanceConfig, now = Date.now()): Promise<OwnClearinghouse> {
  if (!bundled() || modeOf(config) === "merchant") return NONE;
  if (mockOnly()) return { ...NONE, open: true, unpaid: true, sample: true };
  const address = payer();
  if (!address) return NONE;
  const record = await store().read();
  if (!record) return { ...NONE, open: true, unpaid: true };
  const wallet = await keptWallet(address, record.done, now);
  if (record.done || (wallet && covers(record, wallet) && (await finish(record)))) {
    return { ...NONE, setup: { step: "ready", limit_usd: record.limit_usd, address, send_eth: null, send_usd: null, reserve_usd: null, arrived_eth: null }, address, taking_back: wallet && takingBack(wallet) };
  }
  return { ...NONE, open: true, unpaid: true, setup: await progress(record, address, wallet) };
}

/** Keeps what jobs may spend to start with, and works out the ETH for it. It can be chosen again until payments are set up. */
export async function chooseFirstLimit(config: InstanceConfig, limitUsd: number): Promise<ClearinghouseSetup> {
  const { open, sample } = await ownClearinghouse(config);
  if (!open || sample) throw new Error("Payments can't be set up from here.");
  if (!Number.isInteger(limitUsd) || limitUsd < 1 || limitUsd > 100_000) throw new Error("Choose a whole number of dollars.");
  const price = await keptEthPrice();
  if (price === null) throw new Error("Arbitrum One didn't answer, so the amount to send couldn't be worked out. Try again.");
  const eth = Math.ceil(Math.max(limitUsd / price, LEAST_DEPOSIT_ETH) * 10_000) / 10_000;
  await store().save({ limit_usd: limitUsd, deposit_eth: eth.toFixed(4), done: false });
  const { setup } = await ownClearinghouse(config);
  if (!setup) throw new Error("That wasn't saved. Try again.");
  return setup;
}

/**
 * What there is to spend, as far as the wallet goes. The engine counts a limit and never sees the ETH: until the wallet has
 * some there is nothing, and once it is asked for back the network pays for nothing, whatever the limit.
 */
export function backed(standing: SpendStanding, own: Pick<OwnClearinghouse, "unpaid" | "taking_back">): SpendStanding {
  if (own.unpaid) return spendStanding([]);
  return own.taking_back ? { ...standing, left_usd: 0, state: "blocked", risk: null, days_left: null } : standing;
}

let price: { at: number; usd: number | null } | null = null;

/** Dollars for one ETH, up to five minutes old. Null when it can't be read, which is soon tried again. */
export async function keptEthPrice(now = Date.now()): Promise<number | null> {
  if (price && now - price.at < (price.usd === null ? 10_000 : 300_000)) return price.usd;
  const usd = await readEthPrice(arbitrum()).catch(() => null);
  price = { at: now, usd };
  return usd;
}

/** On sample data, what a reserve of about half an ETH covers. */
const SAMPLE_LARGEST_USD = 6.5;

/**
 * The most expensive job the wallet can pay for right now, in dollars. It needs only the wallet's address, so an instance
 * whose clearinghouse runs somewhere else can say it too. Null when there is no address, when Arbitrum One doesn't answer,
 * and when the ETH has been asked for back. Callers must have checked the operator role first.
 */
export async function largestJob(now = Date.now()): Promise<number | null> {
  if (mockOnly()) return SAMPLE_LARGEST_USD;
  const address = payer();
  if (!address) return null;
  const [wallet, ethUsd] = await Promise.all([keptWallet(address, true, now), keptEthPrice(now)]);
  return wallet === null || ethUsd === null || takingBack(wallet) !== null ? null : largestJobUsd(wallet.reserve, ethUsd);
}

/** For tests, which each have a wallet of their own. */
export function forgetWallet(): void {
  kept = null;
  price = null;
}
