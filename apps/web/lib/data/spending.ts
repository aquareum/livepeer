import "server-only";

import { least, type SpendingStore } from "@livepeer/api-client";
import { and, eq, gte, inArray, isNotNull, isNull, ne, schema, sql, type Database } from "@livepeer/db";

/** The two tables differ only in their names and in what `holderId` refers to. */
type Table = typeof schema.agentSpending;
const TABLES = {
  agents: { holders: schema.agentConnections, spending: schema.agentSpending },
  keys: { holders: schema.apiKeys, spending: schema.apiKeySpending as unknown as Table },
};

/** What agents, or people's API keys, have spent, in Postgres. The row of each has its limits (`holders`). */
export function postgresSpending(db: Database, of: keyof typeof TABLES): SpendingStore {
  const { holders, spending } = TABLES[of];
  const total = sql<number>`coalesce(sum(${spending.credits}), 0)`.mapWith(Number);
  return {
    async reserve({ id, ref, credits, month, day, at, most = null }) {
      return db.transaction(async (tx) => {
        // Holding the row of what spends makes its other requests wait, so what is added up here is still so when it is written.
        const [limits] = await tx.select({ month: holders.limitCredits, day: holders.dailyLimitCredits }).from(holders).where(eq(holders.id, id)).for("update");
        if (!limits) return { room: false, period: "month", limit: 0, left: 0 };
        const [already] = await tx.select({ generationId: spending.generationId }).from(spending).where(and(eq(spending.holderId, id), eq(spending.ref, ref)));
        if (already?.generationId) return { room: true, added: false };
        for (const [period, limit, since] of [["month", least(limits.month, most), month], ["day", limits.day, day]] as const) {
          if (limit === null) continue;
          const [others] = await tx.select({ credits: total }).from(spending).where(and(eq(spending.holderId, id), ne(spending.ref, ref), gte(spending.createdAt, new Date(since))));
          const spent = others?.credits ?? 0;
          if (spent + credits > limit) return { room: false, period, limit, left: Math.max(0, limit - spent) };
        }
        await tx.insert(spending).values({ holderId: id, ref, credits, createdAt: new Date(at) }).onConflictDoUpdate({ target: [spending.holderId, spending.ref], set: { credits, createdAt: new Date(at) } });
        return { room: true, added: !already };
      });
    },
    async count({ id, ref, generationId, credits, at }) {
      await db.insert(spending).values({ holderId: id, ref, generationId, credits, createdAt: new Date(at) }).onConflictDoUpdate({ target: [spending.holderId, spending.ref], set: { generationId, credits } });
    },
    async counted(id, ref) {
      return (await db.select({ ref: spending.ref }).from(spending).where(and(eq(spending.holderId, id), eq(spending.ref, ref), isNotNull(spending.generationId)))).length > 0;
    },
    async release(id, ref) {
      await db.delete(spending).where(and(eq(spending.holderId, id), eq(spending.ref, ref), isNull(spending.generationId)));
    },
    async settle(id, generationId, credits) {
      await db.update(spending).set({ credits }).where(and(eq(spending.holderId, id), eq(spending.generationId, generationId)));
    },
    async spentSince(ids, since) {
      if (ids.length === 0) return new Map();
      const rows = await db.select({ id: spending.holderId, credits: total }).from(spending).where(and(inArray(spending.holderId, ids), gte(spending.createdAt, new Date(since)))).groupBy(spending.holderId);
      return new Map(rows.map(({ id, credits }) => [id, credits]));
    },
  };
}
