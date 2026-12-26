import "server-only";

import { randomBytes } from "node:crypto";

import type { ServiceAlert } from "@livepeer/api-client";
import { and, desc, eq, inArray, isNotNull, isNull, lte, schema, sql, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { attentionIn, type ServiceAlertAccess, type ServiceReading } from "../public-api/operations";

const { serviceAlerts: kept, teamAgents: agents } = schema;

/** What comes back this soon after it ended is the same alert going on, so something on the edge doesn't fill the page. */
export const SAME_ALERT_MS = 30 * 60_000;
/** How long an alert is kept once it has ended. */
const KEEP_ENDED_MS = 90 * 24 * 60 * 60_000;
const LISTED = 100;
const DAY_MS = 24 * 60 * 60_000;
/** How long before a team agent's key expires that the team is told. */
export const KEY_ENDING_MS = 7 * DAY_MS;

type Kind = ServiceAlert["kind"];

/** The kinds a reading says anything of. The rest stay as they were. */
const settledBy = ({ health, jobs, funds }: ServiceReading): Kind[] => [
  "engine_unreachable",
  "reports_waiting",
  "agent_key_ending",
  ...(health ? (["engine_not_ready", "discovery_stale", "costs_not_synced", "jobs_waiting"] as const) : []),
  ...(jobs ? (["jobs_failing"] as const) : []),
  ...(funds ? (["funds_low"] as const) : []),
];

export interface ServiceAlerts extends ServiceAlertAccess {
  /** Takes what the service was found to be like: what is wrong is opened or brought up to date, and what is right again ends. */
  note(reading: ServiceReading): Promise<void>;
}

/** What to say of the agents' keys that are about to expire, or have. Null when there is nothing to. */
function keysEnding(keys: ReadonlyArray<{ name: string; expiresAt: Date | null }>, at: number): string | null {
  const ending = keys.flatMap(({ name, expiresAt }) => (expiresAt && expiresAt.getTime() - at <= KEY_ENDING_MS ? [{ name, left: expiresAt.getTime() - at }] : []));
  const [only] = ending;
  if (!only) return null;
  if (ending.length > 1) return ending.every(({ left }) => left <= 0) ? `The keys of ${ending.length} agents have expired` : `The keys of ${ending.length} agents have expired or soon will`;
  if (only.left <= 0) return `${only.name}'s key has expired`;
  const days = Math.ceil(only.left / DAY_MS);
  return `${only.name}'s key expires in ${days === 1 ? "less than a day" : `${days} days`}`;
}

const shown = (row: typeof kept.$inferSelect): ServiceAlert => ({ id: row.id, kind: row.kind as Kind, message: row.message, started_at: row.startedAt.toISOString(), ended_at: row.endedAt?.toISOString() ?? null });

/** What was wrong with the service and when, for the console's bell and its Alerts page. */
function serviceAlertsOver(db: Database, now: () => number): ServiceAlerts {
  return {
    async list(which) {
      const rows = await db.select().from(kept).where(which === "open" ? isNull(kept.endedAt) : which === "ended" ? isNotNull(kept.endedAt) : undefined).orderBy(desc(which === "ended" ? kept.endedAt : kept.startedAt), desc(kept.id)).limit(LISTED);
      return rows.map(shown);
    },

    async note(reading) {
      const at = now();
      const wrong = new Map<Kind, string>(attentionIn(reading, at).map(({ kind, message }) => [kind, message]));
      if (!reading.health) wrong.set("engine_unreachable", "The engine can't be reached");
      // A paused agent's key is refused anyway, so nobody is asked to do anything about it.
      const keys = keysEnding(await db.select({ name: agents.name, expiresAt: agents.expiresAt }).from(agents).where(isNull(agents.pausedAt)).orderBy(agents.expiresAt), at);
      if (keys) wrong.set("agent_key_ending", keys);
      const settled = settledBy(reading);
      const changes = (open: Array<typeof kept.$inferSelect>) => ({
        started: [...wrong].filter(([kind]) => !open.some((row) => row.kind === kind)),
        said: open.filter((row) => wrong.has(row.kind as Kind) && wrong.get(row.kind as Kind) !== row.message),
        ended: open.filter((row) => settled.includes(row.kind as Kind) && !wrong.has(row.kind as Kind)),
      });
      const none = ({ started, said, ended }: ReturnType<typeof changes>) => started.length + said.length + ended.length === 0;
      // Most readings change nothing, and those take no lock.
      if (none(changes(await db.select().from(kept).where(isNull(kept.endedAt))))) return;
      await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('service_alerts'))`);
        const { started, said, ended } = changes(await tx.select().from(kept).where(isNull(kept.endedAt)));
        if (ended.length > 0) await tx.update(kept).set({ endedAt: new Date(at) }).where(inArray(kept.id, ended.map(({ id }) => id)));
        for (const row of said) await tx.update(kept).set({ message: wrong.get(row.kind as Kind) as string }).where(eq(kept.id, row.id));
        for (const [kind, message] of started) {
          const [last] = await tx.select().from(kept).where(eq(kept.kind, kind)).orderBy(desc(kept.endedAt)).limit(1);
          if (last?.endedAt && at - last.endedAt.getTime() < SAME_ALERT_MS) await tx.update(kept).set({ message, endedAt: null }).where(eq(kept.id, last.id));
          else await tx.insert(kept).values({ id: `alt_${randomBytes(9).toString("base64url")}`, kind, message, startedAt: new Date(at) });
        }
        await tx.delete(kept).where(and(isNotNull(kept.endedAt), lte(kept.endedAt, new Date(at - KEEP_ENDED_MS))));
      });
    },
  };
}

export const serviceAlerts = storeOver((db) => serviceAlertsOver(db, () => Date.now()));
