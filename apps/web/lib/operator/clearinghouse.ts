import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { readEthPrice, spendStanding, type ClearinghouseSetup, type ClearinghouseTakingBack, type SpendStanding } from "@livepeer/api-client";
import { modeOf, type InstanceConfig } from "@livepeer/config";
import { eq, schema, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { env } from "../env";

/** What `livepeer clearinghouse` has told this instance, and when it last did. */
export interface ClearinghouseRecord {
  setup: ClearinghouseSetup | null;
  taking_back: ClearinghouseTakingBack | null;
  /** When it was last heard from, in unix seconds by its own clock. */
  heard: number;
}

const NOTHING: ClearinghouseRecord = { setup: null, taking_back: null, heard: 0 };
const { instanceSettings } = schema;
const ROW = "clearinghouse";

const store = storeOver((db: Database) => ({
  async read(): Promise<ClearinghouseRecord> {
    const [row] = await db.select().from(instanceSettings).where(eq(instanceSettings.id, ROW));
    return (row?.settings as ClearinghouseRecord | undefined) ?? NOTHING;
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

/** A signature stands for this long either side of when it was made. The command and the app share a clock. */
const STANDS_S = 300;
export const LONGEST_REPORT = 2000;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const oneOf = <T extends string>(value: unknown, all: readonly T[]): value is T => all.includes(value as T);
const ethOrNull = (value: unknown): value is string | null => value === null || (typeof value === "string" && /^\d{1,9}\.\d{4}$/.test(value));
const usdOrNull = (value: unknown): value is number | null => value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);

function setupOf(value: unknown): ClearinghouseSetup | null {
  if (!isObject(value)) return null;
  const { step, limit_usd, wallet, address, send_eth, send_usd, reserve_usd, arrived_eth, problem } = value;
  if (!oneOf(step, ["preparing", "wallet", "eth", "starting", "ready"]) || typeof limit_usd !== "number" || !(limit_usd >= 1)) return null;
  if (wallet !== null && !oneOf(wallet, ["new", "own"])) return null;
  if (address !== null && !(typeof address === "string" && /^0x[0-9a-f]{40}$/i.test(address))) return null;
  if (problem !== null && !oneOf(problem, ["disk", "rpc", "build", "start", "other"])) return null;
  if (!ethOrNull(send_eth) || !ethOrNull(arrived_eth) || !usdOrNull(send_usd) || !usdOrNull(reserve_usd)) return null;
  return { step, limit_usd, wallet, address, send_eth, send_usd, reserve_usd, arrived_eth, problem };
}

function takingBackOf(value: unknown): ClearinghouseTakingBack | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || value.eth === null || !ethOrNull(value.eth) || typeof value.ready_at !== "string" || Number.isNaN(Date.parse(value.ready_at)) || typeof value.done !== "boolean") return undefined;
  return { eth: value.eth, ready_at: value.ready_at, done: value.done };
}

/**
 * Takes a report from `livepeer clearinghouse` on this server. The page shows the address in it and people send ETH
 * there, so it is believed only when signed with SESSION_SECRET, recently, and after the last one. The words signed are
 * the command's own (packages/cli/lib/clearinghouse.mjs). False for anything else, with no reason given.
 */
export async function takeReport(headers: Headers, body: string, now = Date.now()): Promise<boolean> {
  const at = headers.get("x-livepeer-at") ?? "";
  // Read as it is, and not with sessionSecret(), whose stand-in for sample data anyone can look up.
  const secret = env("SESSION_SECRET") ?? "";
  if (!bundled() || secret.length < 32 || body.length > LONGEST_REPORT || !/^\d{1,12}$/.test(at) || Math.abs(now / 1000 - Number(at)) > STANDS_S) return false;
  const given = Buffer.from(headers.get("x-livepeer-signature") ?? "");
  const right = Buffer.from(createHmac("sha256", secret).update(`clearinghouse-setup.v1:${at}.${body}`).digest("base64url"));
  if (given.length !== right.length || !timingSafeEqual(given, right)) return false;
  const kept = await store().read();
  if (Number(at) < kept.heard) return false;

  let report: unknown;
  try {
    report = JSON.parse(body);
  } catch {
    return false;
  }
  if (!isObject(report)) return false;
  if ("setup" in report) {
    const setup = setupOf(report.setup);
    if (!setup) return false;
    // Setting ETH aside ends any wait to have it back.
    await store().save({ setup, taking_back: setup.step === "ready" ? null : kept.taking_back, heard: Number(at) });
    return true;
  }
  const taking_back = takingBackOf(report.taking_back);
  if (taking_back === undefined) return false;
  await store().save({ ...kept, taking_back, heard: Number(at) });
  return true;
}

/** The command speaks every ten seconds. While it starts the network the app restarts, and is deaf for a while. */
const QUIET_S = 60;
const QUIET_STARTING_S = 240;

function heardFrom({ setup, heard }: ClearinghouseRecord, now: number): ClearinghouseSetup | null {
  if (!setup || setup.step === "ready" || setup.problem) return setup;
  return now / 1000 - heard > (setup.step === "starting" ? QUIET_STARTING_S : QUIET_S) ? { ...setup, problem: "quiet" } : setup;
}

export interface OwnClearinghouse {
  /** Whether one can be set up from here, or is being: the bundle, on sample data, on an instance that doesn't sell. */
  open: boolean;
  /** Whether nothing pays for jobs until it is, so that any money there is to show is sample data. */
  unpaid: boolean;
  /** Where setting one up has got to. Null when it hasn't begun. */
  setup: ClearinghouseSetup | null;
  /** The wallet of the one that pays for this instance's jobs. Null when setup didn't make it, or there is none. */
  address: string | null;
  taking_back: ClearinghouseTakingBack | null;
}

/** What there is to show of a clearinghouse of the instance's own. Callers must have checked the operator role first. */
export async function ownClearinghouse(config: InstanceConfig, now = Date.now()): Promise<OwnClearinghouse> {
  if (!bundled() || modeOf(config) === "merchant") return { open: false, unpaid: false, setup: null, address: null, taking_back: null };
  const record = await store().read();
  const done = record.setup?.step === "ready";
  // Back on sample data after it was done, as when the network was taken off again: it can be set up afresh.
  if (mockOnly()) return { open: true, unpaid: true, setup: done ? null : heardFrom(record, now), address: null, taking_back: null };
  return { open: record.setup !== null && !done, unpaid: false, setup: heardFrom(record, now), address: done ? (record.setup?.address ?? null) : null, taking_back: done ? record.taking_back : null };
}

/**
 * What there is to spend, as far as the wallet goes. The engine counts a limit and never sees the ETH: before there is a
 * wallet its figures are samples, and once ETH is asked for back the network pays for nothing, whatever the limit.
 */
export function backed(standing: SpendStanding, own: Pick<OwnClearinghouse, "unpaid" | "taking_back">): SpendStanding {
  if (own.unpaid) return spendStanding([]);
  return own.taking_back ? { ...standing, left_usd: 0, state: "blocked", risk: null, days_left: null } : standing;
}

let price: { at: number; usd: number | null } | null = null;

/** Dollars for one ETH, up to five minutes old. Null when it can't be read, which is tried again in a minute. */
export async function keptEthPrice(now = Date.now()): Promise<number | null> {
  if (price && now - price.at < (price.usd === null ? 60_000 : 300_000)) return price.usd;
  const usd = await readEthPrice().catch(() => null);
  price = { at: now, usd };
  return usd;
}
