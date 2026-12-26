import "server-only";

import { and, desc, eq, isNotNull, isNull, lte, or, schema, sql, type Database } from "@livepeer/db";

import type { WebhookMessage } from "../webhook/send";
import { SET_IN_ENV } from "../webhook/settings";
import type { WebhookStore } from "./webhook";

const { alertDestinations, alertState, webhookDeliveries } = schema;
/** The one row of `alert_state`, which is about the instance and not a person. The destination set in the environment is kept there. */
const ONLY = "alerts";
/** The newest calls that are kept for each destination, whatever became of them. */
const KEPT = 50;

/** The team's destinations: what each is told of, and the calls made to it. */
export function postgresWebhookStore(db: Database): WebhookStore {
  const ensure = () => db.insert(alertState).values({ id: ONLY }).onConflictDoNothing();
  return {
    async kinds(to) {
      const [row] =
        to === SET_IN_ENV
          ? await db.select({ kinds: alertState.webhookAlerts }).from(alertState).where(eq(alertState.id, ONLY))
          : await db.select({ kinds: alertDestinations.kinds }).from(alertDestinations).where(eq(alertDestinations.id, to));
      return row?.kinds ?? null;
    },
    async choose(to, kinds) {
      if (to !== SET_IN_ENV) return (await db.update(alertDestinations).set({ kinds }).where(eq(alertDestinations.id, to)).returning({ id: alertDestinations.id })).length > 0;
      await ensure();
      await db.update(alertState).set({ webhookAlerts: kinds }).where(eq(alertState.id, ONLY));
      return true;
    },
    async add(to, { id, message }, now, until) {
      await db.transaction(async (tx) => {
        const kind = message.data.kind;
        const own = eq(webhookDeliveries.destination, to);
        // Removing a destination forgets its calls, so one that was removed just now is given no more. Held until this is kept.
        if (to !== SET_IN_ENV && (await tx.select({ id: alertDestinations.id }).from(alertDestinations).where(eq(alertDestinations.id, to)).for("share")).length === 0) return;
        // Each thing an agent found is news of its own, and a newer one doesn't make it out of date.
        if (kind && kind !== "agent_finding") await tx.update(webhookDeliveries).set({ nextAt: null }).where(and(own, eq(webhookDeliveries.kind, kind), isNotNull(webhookDeliveries.nextAt)));
        await tx.insert(webhookDeliveries).values({ id, destination: to, kind, message, at: new Date(now), nextAt: new Date(until) });
        await tx.delete(webhookDeliveries).where(and(own, sql`${webhookDeliveries.seq} <= (select ${webhookDeliveries.seq} from ${webhookDeliveries} where ${own} order by ${webhookDeliveries.seq} desc offset ${KEPT} limit 1)`));
      });
    },
    async tried(id, at, problem, next) {
      await db
        .update(webhookDeliveries)
        .set({ at: new Date(at), problem, ...(problem ? { failures: sql`${webhookDeliveries.failures} + 1` } : {}), nextAt: next === null ? null : new Date(next) })
        // One that a newer call has made out of date since stays given up.
        .where(and(eq(webhookDeliveries.id, id), isNotNull(webhookDeliveries.nextAt)));
    },
    async takeDue(to, now, until) {
      const rows = await db.update(webhookDeliveries).set({ nextAt: new Date(until) }).where(and(eq(webhookDeliveries.destination, to), lte(webhookDeliveries.nextAt, new Date(now)))).returning();
      return rows.map(({ id, message, failures }) => ({ id, message: message as WebhookMessage, failures }));
    },
    async last(to) {
      const [row] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.destination, to)).orderBy(desc(webhookDeliveries.seq)).limit(1);
      return row ? { at: row.at.toISOString(), problem: row.problem, again: row.nextAt !== null } : null;
    },
    async claimTest(to, now, every) {
      const before = new Date(now - every);
      if (to !== SET_IN_ENV) {
        const claimed = await db
          .update(alertDestinations)
          .set({ testedAt: new Date(now) })
          .where(and(eq(alertDestinations.id, to), or(isNull(alertDestinations.testedAt), lte(alertDestinations.testedAt, before))))
          .returning({ id: alertDestinations.id });
        return claimed.length > 0;
      }
      await ensure();
      const claimed = await db
        .update(alertState)
        .set({ webhookTestedAt: new Date(now) })
        .where(and(eq(alertState.id, ONLY), or(isNull(alertState.webhookTestedAt), lte(alertState.webhookTestedAt, before))))
        .returning({ id: alertState.id });
      return claimed.length > 0;
    },
  };
}
