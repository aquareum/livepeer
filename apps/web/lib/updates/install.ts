import "server-only";

import { timingSafeEqual } from "node:crypto";

import type { UpdateProgress } from "@livepeer/api-client";
import { eq, schema, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { env } from "../env";

/** What is kept of the update an owner asked for. The helper on the server does it and says how it is going (docs/updates.md). */
interface UpdateRecord extends UpdateProgress {
  /** Until when nothing new may be made, in milliseconds. It runs out by itself, so an update that died can't leave the door shut. */
  closed_until?: number;
}

/** What the helper says it is doing. */
export type HelperStep = "waiting" | "building" | "ready" | "installing" | "done" | "went_back" | "failed" | "current";
export interface HelperSays {
  step: HelperStep;
  version?: string;
  why?: string;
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
/** How long the door is shut for: longer than it takes to stop, copy and start again. */
const CLOSED_MS = 15 * 60_000;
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
}));

const read = () => rows().read<UpdateRecord>(ROW);
const save = async (record: UpdateRecord): Promise<UpdateRecord> => {
  await rows().write(ROW, record);
  return record;
};
const now = (): string => new Date().toISOString();
const shown = ({ version, state, making, why, at }: UpdateRecord): UpdateProgress => ({ version, state, making, why, at });

const ENDED: ReadonlyArray<UpdateProgress["state"]> = ["done", "went_back", "failed", "cancelled"];
/** Nothing that runs has been touched in these. */
const EARLY: ReadonlyArray<UpdateProgress["state"]> = ["asked", "building", "waiting"];

/** Whether an update is about to restart everything, so that nothing new may start. */
export async function updating(): Promise<boolean> {
  if (env("LIVEPEER_BUNDLE") !== "1") return false;
  const record = await read();
  return (record?.closed_until ?? 0) > Date.now();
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

export async function askForUpdate(version: string): Promise<UpdateProgress> {
  const under = await lastUpdate();
  if (under && !ENDED.includes(under.state)) return under;
  return shown(await save({ version, state: "asked", making: 0, why: null, at: now() }));
}

/** Null when it is already being installed, or there is none. */
export async function callOffUpdate(): Promise<UpdateProgress | null> {
  const record = await read();
  if (!record || !EARLY.includes(record.state)) return null;
  // The door may just have been shut for it.
  const { closed_until: _shut, ...open } = record;
  return shown(await save({ ...open, state: "cancelled", making: 0, at: now() }));
}

export function isHelper(authorization: string | null): boolean {
  const token = env("UPDATES_TOKEN");
  if (!token || token.length < 32) return false;
  const [given, right] = [Buffer.from(authorization ?? ""), Buffer.from(`Bearer ${token}`)];
  return given.length === right.length && timingSafeEqual(given, right);
}

/**
 * Hears what the helper is doing and answers with what it may do next. `making` counts everything being made right now. The
 * door is shut before it is counted, so nothing can start between the count and the restart, and opened again if there was anything.
 */
export async function hear({ step, version, why }: HelperSays, making: () => Promise<number>, pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))): Promise<HelperTold> {
  const record = await read();
  if (step === "waiting") {
    await rows().write(HEARD_ROW, { at: Date.now() });
    // Handed over once: from then on it is the one doing it that speaks.
    if (record?.state !== "asked" || Date.now() - Date.parse(record.at) > SILENT_MS) return { install: null };
    await save({ ...record, state: "building", at: now() });
    return { install: record.version };
  }
  const about = version ?? record?.version ?? "";
  // One started in a terminal was asked for by nobody here, and is shown all the same.
  const known: UpdateRecord = record?.version === about ? record : { version: about, state: "asked", making: 0, why: null, at: now() };
  const { closed_until: _shut, ...open } = known;
  switch (step) {
    case "building":
      if (known.state !== "cancelled") await save({ ...open, state: "building", at: now() });
      return {};
    case "ready": {
      if (known.state === "cancelled") return { cancelled: true };
      // Asked first with the door open, so that a busy hour isn't one refusal after another.
      let count = await making();
      if (count === 0) {
        await save({ ...known, state: "waiting", making: 0, closed_until: Date.now() + CLOSED_MS, at: now() });
        await pause(LAST_IN_MS);
        count = await making();
      }
      // It may have been called off while that was looked at.
      if ((await read())?.state === "cancelled") return { cancelled: true };
      if (count > 0) {
        await save({ ...open, state: "waiting", making: count, at: now() });
        return { go: false, making: count };
      }
      await save({ ...open, state: "installing", making: 0, closed_until: Date.now() + CLOSED_MS, at: now() });
      return { go: true, making: 0 };
    }
    case "installing":
      await save({ ...known, state: "installing", making: 0, closed_until: Date.now() + CLOSED_MS, at: now() });
      return {};
    case "current":
      if (record) await save({ ...open, state: "cancelled", at: now() });
      return {};
    default:
      await save({ ...open, state: step, making: 0, why: why?.slice(0, LONGEST_WHY) ?? null, at: now() });
      return {};
  }
}
