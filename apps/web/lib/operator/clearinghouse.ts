import "server-only";

import { CLEARINGHOUSE_FEES_ETH, CLEARINGHOUSE_RESERVE_ETH, ethOf, largestJobUsd, readClearinghouseWallet, readEthPrice, spendStanding, type ArbitrumRpc, type ClearinghouseSetup, type ClearinghouseTakingBack, type ClearinghouseWallet, type EthTopUp, type Grant, type PayingWallet, type PaymentProvider, type SpendStanding } from "@livepeer/api-client";
import { modeOf, type InstanceConfig } from "@livepeer/config";
import { and, eq, schema, sql, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { env } from "../env";
import { instance } from "../instance";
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

/**
 * The last ETH someone chose to add, and where the count of what arrives has got to. What jobs may spend is raised by whatever
 * is set aside, once, whether or not anyone chose an amount first.
 */
interface TopUpRecord {
  /** What was chosen. Nothing when nobody has. */
  usd: number;
  send_eth: string;
  /** The least the wallet has had since it was last counted, in wei. Whatever is there above this has arrived (`leastOf`). */
  balance_wei: string;
  deposit_wei: string;
  reserve_wei: string;
  /** Names the raise to the engine, so that it is added once however often it is tried. */
  ref: string;
  /** What it is being raised by, kept before the engine is asked so that every try asks for the same. Null when nothing is. */
  raise_usd: string | null;
  /** Whether that is for ETH that arrived, and not only for some that was there already. */
  arrival?: boolean;
  /** Missing from a record kept before ETH that nobody chose was counted, so all that is there is counted first. */
  follows?: true;
  /** Whether all that arrived went into the reserve, which is filled first when it is short, so that none is for jobs. */
  reserved: boolean;
  /** When some was last counted, in milliseconds. Null while someone is waiting for theirs. */
  done_at: number | null;
}

/** An earlier record counts when its setup was finished, and otherwise an amount is asked for again. */
function recordOf(kept: ClearinghouseRecord | EarlierRecord | undefined): ClearinghouseRecord | null {
  if (!kept) return null;
  if ("deposit_eth" in kept) return kept;
  return kept.setup?.step === "ready" ? { limit_usd: kept.setup.limit_usd, deposit_eth: "0.0000", done: true } : null;
}

const { instanceSettings } = schema;
const ROW = "clearinghouse";
const TOP_UP_ROW = "eth_top_up";

const write = async (db: Database, id: string, settings: object): Promise<void> => {
  const values = { settings, updatedAt: new Date() };
  await db.insert(instanceSettings).values({ id, ...values }).onConflictDoUpdate({ target: instanceSettings.id, set: values });
};

const store = storeOver((db: Database) => ({
  async read(): Promise<ClearinghouseRecord | null> {
    const [row] = await db.select().from(instanceSettings).where(eq(instanceSettings.id, ROW));
    return recordOf(row?.settings as ClearinghouseRecord | EarlierRecord | undefined);
  },
  async save(record: ClearinghouseRecord): Promise<void> {
    await write(db, ROW, record);
  },
  async readTopUp(): Promise<TopUpRecord | null> {
    const [row] = await db.select().from(instanceSettings).where(eq(instanceSettings.id, TOP_UP_ROW));
    return (row?.settings as TopUpRecord | undefined) ?? null;
  },
  /** Keeps `next` in the place of `before`. False, changing nothing, when something else has been kept since that was read. */
  async replaceTopUp(before: TopUpRecord | null, next: TopUpRecord): Promise<boolean> {
    const values = { settings: next, updatedAt: new Date() };
    const kept = before
      ? await db.update(instanceSettings).set(values).where(and(eq(instanceSettings.id, TOP_UP_ROW), sql`${instanceSettings.settings} = ${JSON.stringify(before)}::jsonb`)).returning({ id: instanceSettings.id })
      : await db.insert(instanceSettings).values({ id: TOP_UP_ROW, ...values }).onConflictDoNothing().returning({ id: instanceSettings.id });
    return kept.length > 0;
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
const KEPT_MS = { changing: 1500, paying: 60_000 };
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

/** On sample data, about what half an ETH in reserve allows, and more set aside than the sample funds let jobs spend. */
const SAMPLE_WALLET: PayingWallet = { usd: 2500, eth: "1.2500", reserve_eth: "0.4900", largest_usd: 6.5 };

/** What an ETH is worth on sample data, where Arbitrum One isn't asked. */
const SAMPLE_ETH_USD = 2000;

/** Whether something sets aside the ETH that arrives in the wallet: the bundle's `wallet` service, or one like it that WALLET_SETS_ASIDE says is there. */
const setsAside = () => bundled() || env("WALLET_SETS_ASIDE") === "1";

/** Whether ETH can be added from the console: there is a wallet, and what is sent to it ends up paying for jobs. */
export const canAddEth = (): boolean => mockOnly() || (payer() !== null && setsAside());

/** Whether the instance knows which wallet pays for its jobs, so that what is left can be told from the money and not only from the limit. */
export const knowsWallet = (): boolean => mockOnly() || payer() !== null;

const dollarsOf = (wei: bigint, ethUsd: number) => Math.floor((Number(wei) / 1e18) * ethUsd * 100) / 100;

/** ETH still on its way, and whether the wallet may be about to change, or just has, so that nobody keeps it long. */
async function addingTo(now: number): Promise<{ added: TopUpRecord | null; changing: boolean }> {
  const last = await store().readTopUp();
  const added = last?.done_at === null ? last : null;
  // Another part of the app may have read the wallet before the ETH was in it.
  return { added, changing: added !== null || (last !== null && now - last.done_at! < 2 * KEPT_MS.paying) };
}

/**
 * What the wallet that pays for this instance's jobs has. It needs only the wallet's address, so an instance whose
 * clearinghouse runs somewhere else can say it too. Null when there is no address and when Arbitrum One doesn't answer.
 * It only reads. Callers must have checked the operator role first.
 */
export async function payingWallet(now = Date.now()): Promise<PayingWallet | null> {
  if (mockOnly()) return SAMPLE_WALLET;
  const address = payer();
  if (!address) return null;
  // Only decides how old an answer may be, so what is left can be said without it.
  const { changing } = await addingTo(now).catch(() => ({ changing: true }));
  const [wallet, ethUsd] = await Promise.all([keptWallet(address, !changing, now), keptEthPrice(now)]);
  if (wallet === null || ethUsd === null) return null;
  if (takingBack(wallet) !== null) return { usd: 0, eth: "0.0000", reserve_eth: ethOf(wallet.reserve), largest_usd: 0 };
  return { usd: dollarsOf(wallet.deposit, ethUsd), eth: ethOf(wallet.deposit), reserve_eth: ethOf(wallet.reserve), largest_usd: largestJobUsd(wallet.reserve, ethUsd) };
}

/** Under a ten-thousandth of an ETH isn't someone's top-up. */
const LEAST_ARRIVAL = 10n ** 14n;
const rise = (now: bigint, before: string) => now - BigInt(before);
/** Set aside since it was chosen, for jobs or in the reserve. */
const arrived = (record: TopUpRecord, wallet: ClearinghouseWallet) => rise(wallet.deposit, record.deposit_wei) + rise(wallet.reserve, record.reserve_wei) >= LEAST_ARRIVAL;

/**
 * Paying for jobs lowers the deposit while someone's ETH is on its way. What they add is counted from the lowest it has been,
 * or what was spent meanwhile would hide it. The same record when nothing is lower.
 */
function leastOf(record: TopUpRecord, wallet: ClearinghouseWallet): TopUpRecord {
  const least = (now: bigint, before: string) => (now < BigInt(before) ? String(now) : before);
  const next = { ...record, balance_wei: least(wallet.balance, record.balance_wei), deposit_wei: least(wallet.deposit, record.deposit_wei), reserve_wei: least(wallet.reserve, record.reserve_wei) };
  return next.balance_wei === record.balance_wei && next.deposit_wei === record.deposit_wei && next.reserve_wei === record.reserve_wei ? record : next;
}

type Funds = ReadonlyArray<Pick<Grant, "funded" | "spent">>;
const leftOf = (grants: Funds) => grants.reduce((left, { funded, spent }) => left + Number(funded.amount) - Number(spent.amount), 0);
/** What is set aside past what jobs may spend, in whole cents. The limit is never raised past the money. */
const unused = (usd: number, grants: Funds) => Math.max(0, Math.floor((usd - leftOf(grants)) * 100 + 1e-6) / 100);

/** Under this, what is set aside past what jobs may spend is only the price of ETH moving. */
const LEAST_UNUSED_USD = 1;

/** Whether what jobs may spend is still what an owner is choosing for the first time, which `finish` sets. */
const settingUp = async () => bundled() && modeOf(await instance()) !== "merchant" && (await store().read())?.done !== true;

/** Whether the engine hasn't answered for a raise yet. A record from before `follows` kept its raise once it was counted. */
const raising = (record: TopUpRecord) => record.raise_usd !== null && (record.follows === true || record.done_at === null);
const newRef = () => `eth-top-up-${crypto.randomUUID()}`;
const has = ({ balance, deposit, reserve }: ClearinghouseWallet) => ({ balance_wei: String(balance), deposit_wei: String(deposit), reserve_wei: String(reserve) });

/** Asks the engine for a raise that was kept, then goes back to looking out for ETH. */
async function raise(record: TopUpRecord, budgets: PaymentProvider["budgets"], grantId: string): Promise<void> {
  if (Number(record.raise_usd) > 0) await budgets.fundGrant(grantId, { amount: record.raise_usd!, currency: "USD" }, record.ref);
  // What was there already isn't what someone waiting has sent.
  const waits = record.done_at === null && record.arrival === false;
  await store().replaceTopUp(record, { ...record, ref: newRef(), raise_usd: null, follows: true, done_at: waits ? null : Date.now() });
}

async function count(now: number): Promise<void> {
  const address = payer();
  if (mockOnly() || !address) return;
  const { added, changing } = await addingTo(now);
  if (!added && (await settingUp())) return;
  const [wallet, ethUsd, before] = await Promise.all([keptWallet(address, !changing, now), keptEthPrice(now), store().readTopUp()]);
  if (wallet === null || ethUsd === null) return;
  const { budgets, features } = await paymentProvider();
  if (before && raising(before)) {
    const [grant] = await budgets.listGrants();
    if (!grant) throw new Error("the engine has no grant for this instance yet");
    return raise(before, budgets, grant.id);
  }
  const least = before && leastOf(before, wallet);
  // Another part of the app is counting it, or another amount was chosen since.
  if (least !== before && !(await store().replaceTopUp(before, least!))) return;
  if (takingBack(wallet) !== null || !features.fund_grants) return;
  const grants = await budgets.listGrants();
  const [grant] = grants;
  if (!grant) {
    if (added) throw new Error("the engine has no grant for this instance yet");
    return;
  }
  const here = least !== null && arrived(least, wallet);
  const free = unused(dollarsOf(wallet.deposit, ethUsd), grants);
  // Paying for jobs costs a little more or less than they were counted at, so ETH can be left over when the limit runs out.
  const first = least?.follows !== true;
  const all = free >= LEAST_UNUSED_USD && (first || leftOf(grants) < LEAST_UNUSED_USD);
  if (!here && !all && !first) return;
  const came = here ? over(rise(wallet.deposit, least.deposit_wei)) : 0n;
  const next: TopUpRecord = {
    ...(least ?? { usd: 0, send_eth: "0.0000", ref: newRef(), done_at: now }),
    // Someone's ETH may still be on its way, and is told from what was there when they chose it.
    ...(least?.done_at === null && !here ? { balance_wei: least.balance_wei, deposit_wei: least.deposit_wei, reserve_wei: least.reserve_wei } : has(wallet)),
    raise_usd: (all ? free : Math.min(dollarsOf(came, ethUsd), free)).toFixed(2),
    reserved: here ? came < LEAST_ARRIVAL : (least?.reserved ?? false),
    arrival: here,
    follows: true,
  };
  if (await store().replaceTopUp(least, next)) await raise(next, budgets, grant.id);
}

let counting: Promise<boolean> | null = null;

/**
 * Lets jobs spend the ETH that was set aside since it was last looked at, whoever sent it and however much came. The limit is
 * never raised past what the wallet has. It is called only for someone who may manage money, and by the alert round, which is
 * how ETH is counted when nobody has the page open. False when the engine didn't take it, and it is tried again.
 */
export function countArrival(now = Date.now()): Promise<boolean> {
  counting ??= count(now)
    .then(
      () => true,
      (error: unknown) => {
        console.error(`[funding] what arrived can't be spent yet, and will be tried again: ${error instanceof Error ? error.message : "unknown"}`);
        return false;
      },
    )
    .finally(() => {
      counting = null;
    });
  return counting;
}

/** Works out the ETH for an amount, and remembers what the wallet has now so that its arrival is seen. */
export async function chooseTopUp(usd: number): Promise<EthTopUp> {
  if (!canAddEth()) throw new Error("ETH can't be added from here.");
  if (!Number.isInteger(usd) || usd < 1 || usd > 100_000) throw new Error("Choose a whole number of dollars.");
  // Whatever arrived before is counted first, or it would be lost.
  if (!(await countArrival())) throw new Error("Your instance didn't answer, so nothing was started. Try again in a minute.");
  const address = mockOnly() ? null : payer();
  const ethUsd = mockOnly() ? SAMPLE_ETH_USD : await keptEthPrice();
  const wallet = address && (await keptWallet(address, false, Date.now()));
  if (ethUsd === null || (address && !wallet)) throw new Error("Arbitrum One didn't answer, so the amount to send couldn't be worked out. Try again.");
  const send_eth = (Math.ceil((usd / ethUsd) * 10_000) / 10_000).toFixed(4);
  if (wallet) {
    if (takingBack(wallet) !== null) throw new Error("Your ETH is on its way back. Start payments again first.");
    const before = await store().readTopUp();
    if (before && raising(before)) throw new Error("Your last top-up is still being added. Try again in a minute.");
    // One made before anything was counted leaves what is there to be counted.
    const next: TopUpRecord = { usd, send_eth, ...has(wallet), ref: newRef(), raise_usd: null, reserved: false, done_at: null, ...(before?.follows ? { follows: true } : {}) };
    if (!(await store().replaceTopUp(before, next))) throw new Error("Your last top-up has just changed. Try again.");
  }
  return { usd, send_eth, address, step: "waiting" };
}

/** Where the ETH someone is adding has got to. Null when nobody is. */
export async function readTopUp(now = Date.now()): Promise<EthTopUp | null> {
  const address = payer();
  if (!address || mockOnly()) return null;
  await countArrival(now);
  const record = await store().readTopUp();
  if (!record || record.usd === 0) return null;
  const at = { usd: record.usd, send_eth: record.send_eth, address };
  if (record.done_at !== null) return { ...at, step: record.reserved ? "reserve" : "done" };
  const wallet = await keptWallet(address, false, now);
  const here = wallet !== null && ((raising(record) && record.arrival !== false) || arrived(record, wallet) || wallet.balance - BigInt(record.balance_wei) >= LEAST_ARRIVAL);
  return { ...at, step: here ? "arriving" : "waiting" };
}

/** For tests, which each have a wallet of their own. */
export function forgetWallet(): void {
  kept = null;
  price = null;
}
