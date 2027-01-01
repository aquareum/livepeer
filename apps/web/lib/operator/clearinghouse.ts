import "server-only";

import { CLEARINGHOUSE_FEES_ETH, CLEARINGHOUSE_RESERVE_ETH, ethOf, largestJobUsd, readClearinghouseWallet, readEthPrice, spendStanding, type ArbitrumRpc, type BuyerChecks, type ClearinghouseSetup, type ClearinghouseTakingBack, type ClearinghouseWallet, type EthTopUp, type Grant, type PayingWallet, type PaymentProvider, type SpendStanding } from "@livepeer/api-client";
import { and, eq, schema, sql, type Database } from "@livepeer/db";

import { onePersons } from "../auth/desktop";
import { storeOver } from "../data/database";
import { env } from "../env";
import { paysByCard } from "./cards";
import { paymentProvider } from "./client";
import { ethSeller, toBuy } from "./eth-seller";
import { noteFunding } from "./funding-readings";
import { giveAllToOwner } from "./own-budget";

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
  /** How much ETH that is, where all of it is what arrived. */
  raise_eth?: string | null;
  /** Whether that is for ETH that arrived, and not only for some that was there already. */
  arrival?: boolean;
  /** Missing from a record kept before ETH that nobody chose was counted, so all that is there is counted first. */
  follows?: true;
  /** Whether all that arrived went into the reserve, which is filled first when it is short, so that none is for jobs. */
  reserved: boolean;
  /** When some was last counted, in milliseconds. Null while someone is waiting for theirs. */
  done_at: number | null;
}

/** That someone asked for the ETH back in the console, or then to start again. The program that has the wallet asks for it (`walletOrder`). */
interface BackRecord {
  asked: "back" | "again";
  /** When, in milliseconds. */
  at: number;
  /** How much of what was set aside was the reserve, in thousandths, so that starting again can keep jobs as dear as they were. */
  share: number;
  /** When the program first read that it is to start again, in milliseconds. */
  heard_at?: number;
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
const BACK_ROW = "eth_back";
/** What was tried on sample data, which no real wallet is ever told. */
const SAMPLE_BACK_ROW = "eth_back_sample";
const HEARD_ROW = "wallet_program";
/** ETH being added on sample data, where buying it is only tried. */
const SAMPLE_TOP_UP_ROW = "eth_top_up_sample";
interface SampleTopUp {
  usd: number;
  ref: string;
  /** When it was paid for, in milliseconds. */
  paid_at: number | null;
}

/** Whether this instance is on sample data, whatever it is connected to. */
export const mockOnly = (): boolean => env("MOCK_ONLY") === "1" || env("MOCK_ONLY") === "true";
const backRow = () => (mockOnly() ? SAMPLE_BACK_ROW : BACK_ROW);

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
  async readSampleTopUp(): Promise<SampleTopUp | null> {
    const [row] = await db.select().from(instanceSettings).where(eq(instanceSettings.id, SAMPLE_TOP_UP_ROW));
    return (row?.settings as SampleTopUp | undefined) ?? null;
  },
  async saveSampleTopUp(record: SampleTopUp): Promise<void> {
    await write(db, SAMPLE_TOP_UP_ROW, record);
  },
  async readBack(): Promise<BackRecord | null> {
    const [row] = await db.select().from(instanceSettings).where(eq(instanceSettings.id, backRow()));
    return (row?.settings as BackRecord | undefined) ?? null;
  },
  async saveBack(record: BackRecord): Promise<void> {
    await write(db, backRow(), record);
  },
  /** When the program that has the wallet last asked what to do, in milliseconds. */
  async readHeard(): Promise<number | null> {
    const [row] = await db.select().from(instanceSettings).where(eq(instanceSettings.id, HEARD_ROW));
    return (row?.settings as { at: number } | undefined)?.at ?? null;
  },
  async saveHeard(at: number): Promise<void> {
    await write(db, HEARD_ROW, { at });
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

/** Whether the wallet is on the same server: the bundle, where `./livepeer` made it, or a computer whose desktop app did. The command can't reach any other host. */
const bundled = () => env("LIVEPEER_BUNDLE") === "1" || onePersons();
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
    entry.paying = !stopped(wallet);
    return wallet;
  } catch {
    if (kept === entry) kept = null;
    return null;
  }
}

/** Whether what is set aside covers what was chosen. An exchange takes its fee from what is sent, so within a tenth is enough. */
const covers = ({ deposit_eth }: ClearinghouseRecord, { deposit, reserve }: ClearinghouseWallet) => deposit * 10n >= weiOf(deposit_eth) * 9n && reserve >= RESERVE;

async function progress(record: ClearinghouseRecord, address: string, wallet: ClearinghouseWallet | null): Promise<ClearinghouseSetup> {
  const at = { limit_usd: record.limit_usd, address, send_eth: null, send_usd: null, reserve_usd: null, arrived_eth: null, buy_usd: null };
  if (!wallet) return { step: "eth", ...at };
  const reserve = over(RESERVE - wallet.reserve);
  const short = over(over(weiOf(record.deposit_eth) - wallet.deposit) + reserve + FEES - wallet.balance);
  if (short * 10n <= weiOf(record.deposit_eth)) return { step: "starting", ...at };
  const price = await keptEthPrice();
  const usd = (wei: bigint) => (price === null ? null : Math.round((Number(wei) / 1e18) * price));
  const arrived = wallet.balance + wallet.deposit + wallet.reserve;
  // Rounded up, so that what someone types is enough.
  const send_usd = usd(short);
  return { step: "eth", ...at, send_eth: ethOf(short + 10n ** 14n - 1n), send_usd, reserve_usd: usd(reserve), arrived_eth: arrived >= 10n ** 14n ? ethOf(arrived) : null, buy_usd: toBuy(send_usd) };
}

/**
 * The ETH a rise of `more` dollars was paid with, for its statement. Null where it wasn't worth about that: the fund already
 * had some of the limit, or the deposit is the least there can be.
 */
const depositFor = ({ limit_usd, deposit_eth }: ClearinghouseRecord, more: number): string | null =>
  Number(deposit_eth) > LEAST_DEPOSIT_ETH && limit_usd - more <= limit_usd * 0.05 ? deposit_eth : null;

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
      if (more > 0) await noteFunding([await budgets.fundGrant(grant.id, { amount: more.toFixed(2), currency: "USD" }, "clearinghouse-setup-limit")], depositFor(record, more));
      await giveAllToOwner();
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

/** Whether the network pays for nothing from this wallet: nothing is set aside, or it was asked for back. */
const stopped = ({ deposit, reserve, returns_at }: ClearinghouseWallet) => deposit + reserve === 0n || returns_at !== null;
/** The least a wallet with nothing set aside can start from. */
const LEAST_START = RESERVE + weiOf(LEAST_DEPOSIT_ETH) + FEES;

/** How it stands with ETH that was asked for back: what the network says, and what was asked for here that it hasn't been told yet. */
function takingBack(wallet: ClearinghouseWallet, asked: BackRecord["asked"] | null, looksAfter: boolean): ClearinghouseTakingBack | null {
  const { balance, deposit, reserve, returns_at } = wallet;
  const aside = deposit + reserve;
  if (asked === "again" && stopped(wallet)) {
    // With nothing to start from, it is ETH that is missing.
    return aside === 0n && balance < LEAST_START ? null : { step: "starting", eth: ethOf(aside === 0n ? balance : aside), ready_at: null };
  }
  // Where nothing sets ETH aside any more, adding some wouldn't help.
  if (aside === 0n) return asked === "back" ? { step: "back", eth: ethOf(balance), ready_at: null } : bundled() && !looksAfter ? { step: "back", eth: null, ready_at: null } : null;
  if (returns_at) return { step: "waiting", eth: ethOf(aside), ready_at: returns_at };
  return asked === "back" ? { step: "asked", eth: ethOf(aside), ready_at: null } : null;
}

export interface OwnClearinghouse {
  /** Whether payments can be set up from here: the bundle, until they are. */
  open: boolean;
  /** Whether nothing pays for jobs until they are, so that there is no money to show. */
  unpaid: boolean;
  /** Whether this instance is on sample data, so the wallet has to be made on the server first. */
  sample: boolean;
  /** Where setting them up has got to. Null while no amount has been chosen. */
  setup: ClearinghouseSetup | null;
  /** The wallet that pays for this instance's jobs. Null while none does, or when setup didn't make it. */
  address: string | null;
  /** Wherever the wallet is known, and not only in the bundle. */
  taking_back: ClearinghouseTakingBack | null;
}

const NONE: OwnClearinghouse = { open: false, unpaid: false, sample: false, setup: null, address: null, taking_back: null };

/** What there is to show of a clearinghouse of the instance's own. Callers must have checked the operator role first. */
export async function ownClearinghouse(now = Date.now()): Promise<OwnClearinghouse> {
  // One that takes cards is somebody else's, with a wallet of its own that isn't this instance's to show.
  if (paysByCard()) return NONE;
  if (!bundled()) return { ...NONE, taking_back: await readTakingBack(now) };
  if (mockOnly()) return { ...NONE, open: true, unpaid: true, sample: true };
  const address = payer();
  if (!address) return NONE;
  const record = await store().read();
  if (!record) return { ...NONE, open: true, unpaid: true };
  const wallet = await keptWallet(address, record.done, now);
  if (record.done || (wallet && covers(record, wallet) && (await finish(record)))) {
    return { ...NONE, setup: { step: "ready", limit_usd: record.limit_usd, address, send_eth: null, send_usd: null, reserve_usd: null, arrived_eth: null, buy_usd: null }, address, taking_back: await readTakingBack(now) };
  }
  return { ...NONE, open: true, unpaid: true, setup: await progress(record, address, wallet) };
}

/** Keeps what jobs may spend to start with, and works out the ETH for it. It can be chosen again until payments are set up. */
export async function chooseFirstLimit(limitUsd: number): Promise<ClearinghouseSetup> {
  const { open, sample } = await ownClearinghouse();
  if (!open || sample) throw new Error("Payments can't be set up from here.");
  if (!Number.isInteger(limitUsd) || limitUsd < 1 || limitUsd > 100_000) throw new Error("Choose a whole number of dollars.");
  const price = await keptEthPrice();
  if (price === null) throw new Error("Arbitrum One didn't answer, so the amount to send couldn't be worked out. Try again.");
  const eth = Math.ceil(Math.max(limitUsd / price, LEAST_DEPOSIT_ETH) * 10_000) / 10_000;
  await store().save({ limit_usd: limitUsd, deposit_eth: eth.toFixed(4), done: false });
  const { setup } = await ownClearinghouse();
  if (!setup) throw new Error("That wasn't saved. Try again.");
  return setup;
}

/**
 * What there is to spend, as far as the wallet goes. The engine counts a limit and never sees the ETH: until the wallet has
 * some there is nothing, and once it is asked for back the network pays for nothing, whatever the limit.
 */
export function backed(standing: SpendStanding, own: Pick<OwnClearinghouse, "unpaid" | "taking_back">): SpendStanding {
  if (own.unpaid) return spendStanding([]);
  // Until the network has been told, jobs may still be paid for.
  return own.taking_back && own.taking_back.step !== "asked" ? { ...standing, left_usd: 0, state: "blocked", risk: null, days_left: null } : standing;
}

let price: { at: number; usd: number | null } | null = null;

/** Dollars for one ETH, up to five minutes old. Null when it can't be read, which is soon tried again. */
export async function keptEthPrice(now = Date.now()): Promise<number | null> {
  if (price && now - price.at < (price.usd === null ? 10_000 : 300_000)) return price.usd;
  const usd = await readEthPrice(arbitrum()).catch(() => null);
  price = { at: now, usd };
  return usd;
}

/** What an ETH is worth on sample data, where Arbitrum One isn't asked. */
const SAMPLE_ETH_USD = 2000;
const SAMPLE_RESERVE = 49n * 10n ** 16n;
/** How long the network holds what is taken back there. */
const SAMPLE_HELD_MS = 2 * 24 * 60 * 60 * 1000;

/** On sample data, half an ETH or so in reserve and as much set aside for jobs as the sample funds let them spend. */
async function sampleWallet(): Promise<Pick<ClearinghouseWallet, "deposit" | "reserve">> {
  const { budgets } = await paymentProvider();
  return { deposit: over(weiOf(leftOf(await budgets.listGrants()) / SAMPLE_ETH_USD)), reserve: SAMPLE_RESERVE };
}

/** Whether something sets aside the ETH that arrives in the wallet: the bundle's `wallet` service, or one like it that WALLET_SETS_ASIDE says is there. */
const setsAside = () => bundled() || env("WALLET_SETS_ASIDE") === "1";

/** Whether ETH can be added from the console: there is a wallet, and what is sent to it ends up paying for jobs. */
export const canAddEth = (): boolean => !paysByCard() && (mockOnly() || (payer() !== null && setsAside()));

/** Whether the instance knows which wallet pays for its jobs, so that what is left can be told from the money and not only from the limit. */
export const knowsWallet = (): boolean => !paysByCard() && (mockOnly() || payer() !== null);

const dollarsOf = (wei: bigint, ethUsd: number) => Math.floor((Number(wei) / 1e18) * ethUsd * 100) / 100;

/** ETH still on its way, and whether the wallet may be about to change, or just has, so that nobody keeps it long. */
async function addingTo(now: number): Promise<{ added: TopUpRecord | null; changing: boolean }> {
  const last = await store().readTopUp();
  const added = last?.done_at === null ? last : null;
  const back = await store().readBack();
  // Another part of the app may have read the wallet before the ETH was in it.
  const lately = (at: number) => now - at < 2 * KEPT_MS.paying;
  return { added, changing: added !== null || (last !== null && lately(last.done_at!)) || (back !== null && (back.asked === "back" || lately(back.at))) };
}

/**
 * What the wallet that pays for this instance's jobs has. It needs only the wallet's address, so an instance whose
 * clearinghouse runs somewhere else can say it too. Null when there is no address and when Arbitrum One doesn't answer.
 * It only reads. Callers must have checked the operator role first.
 */
export async function payingWallet(now = Date.now()): Promise<PayingWallet | null> {
  if (!knowsWallet()) return null;
  if (mockOnly()) {
    const { deposit, reserve } = await sampleWallet();
    return toldOf({ balance: 0n, deposit, reserve, returns_at: (await readTakingBack(now)) ? "" : null }, SAMPLE_ETH_USD);
  }
  const address = payer();
  if (!address) return null;
  // Only decides how old an answer may be, so what is left can be said without it.
  const { changing } = await addingTo(now).catch(() => ({ changing: true }));
  const [wallet, ethUsd] = await Promise.all([keptWallet(address, !changing, now), keptEthPrice(now)]);
  if (wallet === null || ethUsd === null) return null;
  return toldOf(wallet, ethUsd);
}

function toldOf(wallet: ClearinghouseWallet, ethUsd: number): PayingWallet {
  const reserve = { reserve_eth: ethOf(wallet.reserve), reserve_usd: dollarsOf(wallet.reserve, ethUsd) };
  if (stopped(wallet)) return { usd: 0, eth: "0.0000", ...reserve, largest_usd: 0 };
  return { usd: dollarsOf(wallet.deposit, ethUsd), eth: ethOf(wallet.deposit), ...reserve, largest_usd: largestJobUsd(wallet.reserve, ethUsd) };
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
const settingUp = async () => bundled() && (await store().read())?.done !== true;

/** Whether the engine hasn't answered for a raise yet. A record from before `follows` kept its raise once it was counted. */
const raising = (record: TopUpRecord) => record.raise_usd !== null && (record.follows === true || record.done_at === null);
const newRef = () => `eth-top-up-${crypto.randomUUID()}`;
const has = ({ balance, deposit, reserve }: ClearinghouseWallet) => ({ balance_wei: String(balance), deposit_wei: String(deposit), reserve_wei: String(reserve) });

/** Asks the engine for a raise that was kept, then goes back to looking out for ETH. */
async function raise(record: TopUpRecord, budgets: PaymentProvider["budgets"], grantId: string): Promise<void> {
  if (Number(record.raise_usd) > 0) await noteFunding([await budgets.fundGrant(grantId, { amount: record.raise_usd!, currency: "USD" }, record.ref)], record.raise_eth);
  await giveAllToOwner();
  // What was there already isn't what someone waiting has sent.
  const waits = record.done_at === null && record.arrival === false;
  await store().replaceTopUp(record, { ...record, ref: newRef(), raise_usd: null, raise_eth: null, follows: true, done_at: waits ? null : Date.now() });
}

async function count(now: number): Promise<void> {
  const address = payer();
  if (mockOnly() || !address || paysByCard()) return;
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
  if (stopped(wallet) || !features.fund_grants) return;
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
  const worth = dollarsOf(came, ethUsd);
  const more = all ? free : Math.min(worth, free);
  const next: TopUpRecord = {
    ...(least ?? { usd: 0, send_eth: "0.0000", ref: newRef(), done_at: now }),
    // Someone's ETH may still be on its way, and is told from what was there when they chose it.
    ...(least?.done_at === null && !here ? { balance_wei: least.balance_wei, deposit_wei: least.deposit_wei, reserve_wei: least.reserve_wei } : has(wallet)),
    raise_usd: more.toFixed(2),
    // Only where the raise is for what arrived, give or take what jobs cost beside what they were counted at.
    raise_eth: here && worth > 0 && Math.abs(more - worth) <= worth * 0.05 ? ethOf(came) : null,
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
  // The reserve is filled first, so without this what was added for jobs would go into it, or be too little to set aside.
  const short = wallet ? over(RESERVE - wallet.reserve) : 0n;
  const fees = wallet && short > 0n ? over(FEES - wallet.balance) : 0n;
  const jobs = short > 0n ? Math.max(usd / ethUsd, LEAST_DEPOSIT_ETH) : usd / ethUsd;
  const send_eth = (Math.ceil((jobs + Number(short + fees) / 1e18) * 10_000 - 1e-6) / 10_000).toFixed(4);
  if (await readTakingBack()) throw new Error("Your ETH is on its way back. Start payments again first.");
  if (wallet) {
    if (wallet.returns_at) throw new Error("Your ETH is on its way back. Start payments again first.");
    const before = await store().readTopUp();
    if (before && raising(before)) throw new Error("Your last top-up is still being added. Try again in a minute.");
    // One made before anything was counted leaves what is there to be counted.
    const next: TopUpRecord = { usd, send_eth, ...has(wallet), ref: newRef(), raise_usd: null, reserved: false, done_at: null, ...(before?.follows ? { follows: true } : {}) };
    if (!(await store().replaceTopUp(before, next))) throw new Error("Your last top-up has just changed. Try again.");
  }
  if (mockOnly()) await store().saveSampleTopUp({ usd, ref: newRef(), paid_at: null });
  // Bought, it is what was chosen, unless the reserve has to be filled too.
  return { usd, send_eth, address, step: "waiting", reserve_eth: short > 0n ? ethOf(short) : null, buy_usd: toBuy(short > 0n ? Number(send_eth) * ethUsd : usd) };
}

/** How long pretend ETH takes to arrive, so that its arriving is seen. */
const SAMPLE_ARRIVES_MS = 3000;

/**
 * Buys ETH for the wallet that pays for this instance's jobs, and for no other. On sample data nothing is charged and nothing
 * is sent: what was chosen last arrives a moment later. Callers must have checked the operator role first.
 */
export async function buyEth(usd: number, checks: BuyerChecks, now = Date.now()): Promise<void> {
  const seller = ethSeller();
  if (!seller || toBuy(usd) !== usd) throw new Error("ETH can't be bought from here.");
  if (!mockOnly()) return seller.buy({ usd, address: payer(), checks });
  const record = await store().readSampleTopUp();
  if (!record || record.usd !== usd || record.paid_at !== null) throw new Error("That amount isn't being added any more. Choose it again.");
  await seller.buy({ usd, address: null, checks });
  await store().saveSampleTopUp({ ...record, paid_at: now });
}

async function readSampleTopUp(now: number): Promise<EthTopUp | null> {
  const record = await store().readSampleTopUp();
  if (!record) return null;
  const at = { usd: record.usd, send_eth: (record.usd / SAMPLE_ETH_USD).toFixed(4), address: null, reserve_eth: null, buy_usd: null };
  if (record.paid_at === null) return { ...at, step: "waiting" };
  if (now - record.paid_at < SAMPLE_ARRIVES_MS) return { ...at, step: "arriving" };
  const { budgets } = await paymentProvider();
  const [grant] = await budgets.listGrants();
  // Added once, however often it is asked: the reference is the same.
  if (grant) await budgets.fundGrant(grant.id, { amount: record.usd.toFixed(2), currency: "USD" }, record.ref);
  return { ...at, step: "done" };
}

/** Where the ETH someone is adding has got to. Null when nobody is. */
export async function readTopUp(now = Date.now()): Promise<EthTopUp | null> {
  if (mockOnly()) return readSampleTopUp(now);
  const address = payer();
  if (!address) return null;
  await countArrival(now);
  const record = await store().readTopUp();
  if (!record || record.usd === 0) return null;
  const at = { usd: record.usd, send_eth: record.send_eth, address, reserve_eth: null, buy_usd: null };
  if (record.done_at !== null) return { ...at, step: record.reserved ? "reserve" : "done" };
  const wallet = await keptWallet(address, false, now);
  const here = wallet !== null && ((raising(record) && record.arrival !== false) || arrived(record, wallet) || wallet.balance - BigInt(record.balance_wei) >= LEAST_ARRIVAL);
  return { ...at, step: here ? "arriving" : "waiting" };
}

/** How long after the program that has the wallet last asked it is taken to be there still, and how often its asking is written down. */
const HEARD_MS = { there: 5 * 60_000, written: 60_000 };
/** How long starting again is said to be under way, and how long the program is told to. It takes seconds when all is well. */
const STARTED_MS = { said: 10 * 60_000, done: 24 * 60 * 60_000 };
let heard = 0;

/** What the program that has the wallet is to do with the ETH (packages/cli/lib/set-aside.mjs). */
export interface WalletOrder {
  payments: "on" | "back" | "again";
  reserve_share: number;
}

/**
 * What an owner last asked for, for the program that has the wallet, which asks every few seconds. That it asks is kept, so that
 * taking ETH back is offered only where something will do it.
 * Null on sample data, since a real wallet is never moved by what is tried there.
 */
export async function walletOrder(now = Date.now()): Promise<WalletOrder | null> {
  if (mockOnly()) return null;
  const back = await store().readBack();
  if (now - heard >= HEARD_MS.written) {
    heard = now;
    await store().saveHeard(now);
  }
  if (back?.asked === "again" && back.heard_at === undefined) await store().saveBack({ ...back, heard_at: now });
  // Long done, and what its owner does by hand after that is not to be undone.
  if (!back || (back.asked === "again" && now - (back.heard_at ?? now) >= STARTED_MS.done)) return { payments: "on", reserve_share: 0 };
  return { payments: back.asked, reserve_share: back.asked === "again" ? back.share : 0 };
}

/** Whether the program that has the wallet has asked lately. Anyone could ask in its place, so it decides only what is offered. */
async function isThere(now: number): Promise<boolean> {
  const at = await store().readHeard();
  return at !== null && now - at < HEARD_MS.there;
}

/**
 * Whether ETH can be taken back from the console, and payments started again: the program that has the wallet has asked lately.
 * What was asked for here can always be called off here.
 */
export async function canTakeBack(now = Date.now()): Promise<boolean> {
  if (paysByCard()) return false;
  if (mockOnly()) return !bundled();
  if (payer() === null || !setsAside()) return false;
  if ((await store().readBack())?.asked === "back") return true;
  return isThere(now);
}

/** How it stands with ETH that was asked for back. Null when none was, and when that can't be told. */
export async function readTakingBack(now = Date.now()): Promise<ClearinghouseTakingBack | null> {
  if (mockOnly()) {
    const back = bundled() ? null : await store().readBack();
    if (back?.asked !== "back") return null;
    const { deposit, reserve } = await sampleWallet();
    const eth = ethOf(deposit + reserve);
    const ready = back.at + SAMPLE_HELD_MS;
    return ready <= now ? { step: "back", eth, ready_at: null } : { step: "waiting", eth, ready_at: new Date(ready).toISOString() };
  }
  const address = payer();
  if (!address) return null;
  const back = await store().readBack();
  const { changing } = await addingTo(now);
  const wallet = await keptWallet(address, !changing, now);
  // What was asked for here holds whether or not Arbitrum One answers.
  if (!wallet) return back?.asked === "back" ? { step: "asked", eth: null, ready_at: null } : null;
  return takingBack(wallet, back && (back.asked === "back" || now - back.at < STARTED_MS.said) ? back.asked : null, await isThere(now));
}

/** What asking for it back costs, with room to spare. */
const LEAST_FEE = weiOf(0.0001);
const NOBODY_THERE = "The program that looks after the wallet isn't answering, so nothing was changed. Try again in a few minutes.";

/** Stops jobs and asks for all the ETH back. The network has no way to give back a part. */
export async function takeEthBack(now = Date.now()): Promise<ClearinghouseTakingBack | null> {
  if (!(await canTakeBack(now))) throw new Error(NOBODY_THERE);
  let share = 0;
  if (!mockOnly()) {
    const wallet = await keptWallet(payer()!, false, now);
    if (!wallet) throw new Error("Arbitrum One didn't answer, so nothing was changed. Try again.");
    const aside = wallet.deposit + wallet.reserve;
    if (aside === 0n) throw new Error("Nothing is set aside for jobs, so there is nothing to take back.");
    if (wallet.balance < LEAST_FEE) throw new Error("The wallet has no ETH left for the network's fee, so nothing was changed. Add a little ETH first.");
    share = Number((wallet.reserve * 1000n) / aside);
  }
  await store().saveBack({ asked: "back", at: now, share });
  return readTakingBack(now);
}

/** Starts payments again: what is still on its way back is kept, and what has come back is set aside again. */
export async function startPayments(now = Date.now()): Promise<ClearinghouseTakingBack | null> {
  if (!(await canTakeBack(now))) throw new Error(NOBODY_THERE);
  const back = await store().readBack();
  let share = back?.share ?? 0;
  if (!mockOnly()) {
    const wallet = await keptWallet(payer()!, false, now);
    if (!wallet) throw new Error("Arbitrum One didn't answer, so nothing was changed. Try again.");
    // What is sent to an empty wallet later is for jobs, past the least the reserve needs.
    if (wallet.deposit + wallet.reserve === 0n && wallet.balance < LEAST_START) share = 0;
  }
  await store().saveBack({ asked: "again", at: now, share });
  return readTakingBack(now);
}

/** For tests, which each have a wallet of their own. */
export function forgetWallet(): void {
  kept = null;
  price = null;
  heard = 0;
}
