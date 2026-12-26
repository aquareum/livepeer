import "server-only";

import { and, desc, eq, isNotNull, lte, schema, sql, type Database } from "@livepeer/db";

import type { WebhookMessage } from "../webhook/send";
import type { WebhookStore } from "./webhook";

const { alertState, webhookDeliveries } = schema;
/** The one row of `alert_state`, which is about the instance and not a person. */
const ONLY = "alerts";
/** The newest calls that are kept, whatever became of them. */
const KEPT = 50;

/** The instance's webhook: what it is told of, and the calls made to it. */
export function postgresWebhookStore(db: Database): WebhookStore {
  const ensure = () => db.insert(alertState).values({ id: ONLY }).onConflictDoNothing();
  return {
    async kinds() {
      const [row] = await db.select({ kinds: alertState.webhookAlerts }).from(alertState).where(eq(alertState.id, ONLY));
      return row?.kinds ?? null;
    },
    async choose(kinds) {
      await ensure();
      await db.update(alertState).set({ webhookAlerts: kinds }).where(eq(alertState.id, ONLY));
    },
    async add({ id, message }, now, until) {
      await db.transaction(async (tx) => {
        const kind = message.data.kind;
        // Each thing an agent found is news of its own, and a newer one doesn't make it out of date.
        if (kind && kind !== "agent_finding") await tx.update(webhookDeliveries).set({ nextAt: null }).where(and(eq(webhookDeliveries.kind, kind), isNotNull(webhookDeliveries.nextAt)));
        await tx.insert(webhookDeliveries).values({ id, kind, message, at: new Date(now), nextAt: new Date(until) });
        await tx.delete(webhookDeliveries).where(sql`${webhookDeliveries.seq} <= (select ${webhookDeliveries.seq} from ${webhookDeliveries} order by ${webhookDeliveries.seq} desc offset ${KEPT} limit 1)`);
      });
    },
    async tried(id, at, problem, next) {
      await db
        .update(webhookDeliveries)
        .set({ at: new Date(at), problem, ...(problem ? { failures: sql`${webhookDeliveries.failures} + 1` } : {}), nextAt: next === null ? null : new Date(next) })
        // One that a newer call has made out of date since stays given up.
        .where(and(eq(webhookDeliveries.id, id), isNotNull(webhookDeliveries.nextAt)));
    },
    async takeDue(now, until) {
      const rows = await db.update(webhookDeliveries).set({ nextAt: new Date(until) }).where(lte(webhookDeliveries.nextAt, new Date(now))).returning();
      return rows.map(({ id, message, failures }) => ({ id, message: message as WebhookMessage, failures }));
    },
    async last() {
      const [row] = await db.select().from(webhookDeliveries).orderBy(desc(webhookDeliveries.seq)).limit(1);
      return row ? { at: row.at.toISOString(), problem: row.problem, again: row.nextAt !== null } : null;
    },
    async claimTest(now, every) {
      await ensure();
      const claimed = await db
        .update(alertState)
        .set({ webhookTestedAt: new Date(now) })
        .where(and(eq(alertState.id, ONLY), sql`(${alertState.webhookTestedAt} is null or ${alertState.webhookTestedAt} <= ${new Date(now - every).toISOString()}::timestamptz)`))
        .returning({ id: alertState.id });
      return claimed.length > 0;
    },
  };
}
