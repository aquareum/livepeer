import "server-only";

import { timingSafeEqual } from "node:crypto";

import type { NewWork, UpdateProgress } from "@livepeer/api-client";
import { and, eq, inArray, schema, sql, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { env } from "../env";

/** What is kept of the update an owner asked for. The helper on the server does it and says how it is going (docs/updates.md). */
interface UpdateRecord extends UpdateProgress {
  /** Until when new videos wait in line, in milliseconds. This and the next run out by themselves, so an update that died can't leave the door shut. */
  holding_until?: number;
  /** Until when everything new waits or is refused. */
  closed_until?: number;
  /** Since when, while it is. */
  closed_at?: number;
  /** Its owner chose to stop what is being made. */
  no_wait?: boolean;
}

/** What the helper says it is doing. */
export type HelperStep = "waiting" | "building" | "ready" | "installing" | "done" | "went_back" | "failed" | "current";
export interface HelperSays {
  step: HelperStep;
  version?: string;
  why?: string;
  /** This update leaves the engine running, so no video is lost by it. */
  videosCarryOn?: boolean;
}
/** What a restart would lose. `long`: videos and everything else held in a session. `short`: answers someone is waiting for. */
export interface BeingMade {
  long: number;
  short: number;
}
/** What it is told: a version to install, or whether nothing is being made and it may go ahead. */
export interface HelperTold {
  install?: string | null;
  go?: boolean;
  making?: number;
  cancelled?: boolean;
}

const ROW = "update";
const HEARD_ROW = "update_helper";
/** How long the door is shut for once it goes in: longer than it takes to stop, copy and start again. */
const INSTALLING_MS = 15 * 60_000;
/** How long the line is held, and the door shut, without a word from the helper, which asks every five seconds while it waits. */
const WAITING_MS = 60_000;
/** The longest an answer can take. One still being made after the door was shut for this long has been lost sight of. */
const ANSWERED_MS = 5.5 * 60_000;
/** Longer than a request that was let in before the door shut takes to be written down. */
const LAST_IN_MS = 3000;
/** The helper asks every five seconds. */
const HEARD_MS = 45_000;
/** With no word for this long after it was handed over, the helper never started. */
const SILENT_MS = 3 * 60_000;
/** An update that ended longer ago than this is no longer news. */
const NEWS_MS = 24 * 3_600_000;
const LONGEST_WHY = 400;

const { instanceSettings } = schema;
const rows = storeOver((db: Database) => ({
  async read<T>(id: string): Promise<T | null> {
    const [row] = await db.select().from(instanceSettings).where(eq(instanceSettings.id, id));
    return (row?.settings as T | undefined) ?? null;
  },
  async write(id: string, settings: object): Promise<void> {
    const values = { settings, updatedAt: new Date() };
    await db.insert(instanceSettings).values({ id, ...values }).onConflictDoUpdate({ target: instanceSettings.id, set: values });
  },
  /** Writes an update's next step unless it was called off, looked at and written in one go. Answers with whether it was. */
  async move(record: UpdateRecord): Promise<boolean> {
    const values = { settings: record, updatedAt: new Date() };
    const { settings } = instanceSettings;
    const goesOn = sql`(${settings}->>'state' <> 'cancelled' or ${settings}->>'version' <> ${record.version})`;
    return (await db.insert(instanceSettings).values({ id: ROW, ...values }).onConflictDoUpdate({ target: instanceSettings.id, set: values, setWhere: goesOn }).returning({ id: instanceSettings.id })).length > 0;
  },
  /** Calls the update off and opens the door, only while nothing that runs has been touched, in one go. Null when it is too late. */
  async callOff(): Promise<UpdateRecord | null> {
    const { settings } = instanceSettings;
    const ended = JSON.stringify({ state: "cancelled", making: 0, at: now() } satisfies Partial<UpdateRecord>);
    const calledOff = sql`(${settings} - 'holding_until' - 'closed_until' - 'closed_at') || ${ended}::jsonb`;
    const [row] = await db.update(instanceSettings).set({ settings: calledOff, updatedAt: new Date() }).where(and(eq(instanceSettings.id, ROW), inArray(sql`${settings}->>'state'`, [...EARLY]))).returning({ settings });
    return (row?.settings as UpdateRecord | undefined) ?? null;
  },
}));

const read = () => rows().read<UpdateRecord>(ROW);
const save = async (record: UpdateRecord): Promise<UpdateRecord> => {
  await rows().write(ROW, record);
  return record;
};
const now = (): string => new Date().toISOString();
const shown = ({ version, state, making, videos_carry_on, why, at }: UpdateRecord): UpdateProgress => ({ version, state, making, videos_carry_on, why, at });

/** The same with nothing held. */
const opened = ({ holding_until: _held, closed_until: _shut, closed_at: _since, ...rest }: UpdateRecord): UpdateRecord => rest;

const ENDED: ReadonlyArray<UpdateProgress["state"]> = ["done", "went_back", "failed", "cancelled"];
/** Nothing that runs has been touched in these. */
const EARLY: ReadonlyArray<UpdateProgress["state"]> = ["asked", "building", "waiting"];

/** Whether an update has the door open, holds new videos in line or has shut it. */
export async function doorNow(): Promise<NewWork> {
  if (env("LIVEPEER_BUNDLE") !== "1") return "open";
  const record = await read();
  if ((record?.closed_until ?? 0) > Date.now()) return "closed";
  return (record?.holding_until ?? 0) > Date.now() ? "holding" : "open";
}

/** Whether the helper is on the server and asking. */
export async function helperThere(): Promise<boolean> {
  if (env("UPDATES_HELPER") !== "1" || !env("UPDATES_TOKEN")) return false;
  const heard = await rows().read<{ at: number }>(HEARD_ROW);
  return Date.now() - (heard?.at ?? 0) < HEARD_MS;
}

/** The update under way, or the last one while it is news. */
export async function lastUpdate(): Promise<UpdateProgress | null> {
  const record = await read();
  if (!record) return null;
  const since = Date.now() - Date.parse(record.at);
  if (ENDED.includes(record.state)) return since < NEWS_MS && record.state !== "cancelled" ? shown(record) : null;
  if (record.state === "asked" && since > SILENT_MS) return { ...shown(record), state: "failed", why: "The helper on the server didn't start it" };
  return shown(record);
}

export async function askForUpdate(version: string, wait = true): Promise<UpdateProgress> {
  const under = await lastUpdate();
  if (under && !ENDED.includes(under.state)) return under;
  return shown(await save({ version, state: "asked", making: 0, videos_carry_on: false, why: null, at: now(), ...(wait ? {} : { no_wait: true }) }));
}

/** Null when it is already being installed, or there is none. */
export async function callOffUpdate(): Promise<UpdateProgress | null> {
  const record = await rows().callOff();
  return record && shown(record);
}

export function isHelper(authorization: string | null): boolean {
  const token = env("UPDATES_TOKEN");
  if (!token || token.length < 32) return false;
  const [given, right] = [Buffer.from(authorization ?? ""), Buffer.from(`Bearer ${token}`)];
  return given.length === right.length && timingSafeEqual(given, right);
}

/**
 * Hears what the helper is doing and answers with what it may do next. `making` counts what is being made right now.
 *
 * From the moment the new version is ready, new videos wait in line, so those being made run out within the quarter of an hour a
 * video can take, however many people ask for more. Then the door is shut for everything else, it is counted once more, and
 * answers that are on their way get to arrive. So nothing can start between the last count and the restart.
 *
 * When its owner chose not to wait, it goes in at once, and what can't carry on through it is lost.
 *
 * When the engine keeps running, videos aren't waited for, however long they take: only answers are, which come through the console.
 */
export async function hear({ step, version, why, videosCarryOn = false }: HelperSays, making: () => Promise<BeingMade>, pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))): Promise<HelperTold> {
  const record = await read();
  if (step === "waiting") {
    await rows().write(HEARD_ROW, { at: Date.now() });
    // Handed over once: from then on it is the one doing it that speaks.
    if (record?.state !== "asked" || Date.now() - Date.parse(record.at) > SILENT_MS) return { install: null };
    return { install: (await rows().move({ ...record, state: "building", at: now() })) ? record.version : null };
  }
  const about = version ?? record?.version ?? "";
  // One started in a terminal was asked for by nobody here, and is shown all the same.
  const known: UpdateRecord = record?.version === about ? record : { version: about, state: "asked", making: 0, videos_carry_on: false, why: null, at: now() };
  const open = opened(known);
  switch (step) {
    case "building":
      await rows().move({ ...open, state: "building", at: now() });
      return {};
    case "ready": {
      const goesIn = async (): Promise<HelperTold> => ((await rows().move({ ...open, state: "installing", making: 0, videos_carry_on: videosCarryOn, closed_until: Date.now() + INSTALLING_MS, at: now() })) ? { go: true, making: 0 } : { cancelled: true });
      if (known.no_wait) return goesIn();
      const waitedFor = async (): Promise<BeingMade> => ({ ...(await making()), ...(videosCarryOn ? { long: 0 } : {}) });
      const shutBefore = (known.closed_until ?? 0) > Date.now();
      const waiting = (count: number, more: Partial<UpdateRecord> = {}) => rows().move({ ...open, state: "waiting", making: count, videos_carry_on: videosCarryOn, holding_until: Date.now() + WAITING_MS, at: now(), ...more });
      // Held before it is counted. What was let in just before is seen by the next count at the latest.
      if (!shutBefore && !(await waiting(known.making))) return { cancelled: true };
      let { long, short } = await waitedFor();
      const closed_at = shutBefore ? (known.closed_at ?? Date.now()) : Date.now();
      const shut = () => ({ closed_at, closed_until: Date.now() + WAITING_MS });
      if (long === 0 && !shutBefore) {
        if (!(await waiting(0, shut()))) return { cancelled: true };
        await pause(LAST_IN_MS);
        ({ long, short } = await waitedFor());
      }
      if (long > 0) return (await waiting(long)) ? { go: false, making: long } : { cancelled: true };
      if (short > 0 && Date.now() - closed_at < ANSWERED_MS) return (await waiting(short, shut())) ? { go: false, making: short } : { cancelled: true };
      return goesIn();
    }
    case "installing":
      await save({ ...open, state: "installing", making: 0, closed_until: Date.now() + INSTALLING_MS, at: now() });
      return {};
    case "current":
      if (record) await save({ ...open, state: "cancelled", at: now() });
      return {};
    default:
      await save({ ...open, state: step, making: 0, why: why?.slice(0, LONGEST_WHY) ?? null, at: now() });
      return {};
  }
}
