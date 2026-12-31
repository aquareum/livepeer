import "server-only";

import type { CustomerCost, CustomerJob, CustomerJobStore } from "@livepeer/api-client";
import { and, asc, eq, gte, inArray, isNotNull, lt, lte, min, schema, sql, type Database } from "@livepeer/db";

const { customerJobs: rows, generations } = schema;

const job = (row: typeof rows.$inferSelect): CustomerJob => ({
  id: row.id,
  job_id: row.jobId,
  account_id: row.accountId,
  customer: row.customer,
  app: row.app,
  created_at: row.createdAt.toISOString(),
  cost_usd: row.costUsd,
  failed_usd: row.failedUsd,
  check_at: row.checkAt?.toISOString() ?? null,
});

const when = (at: string | null): Date | null => (at === null ? null : new Date(at));

/** Who shared keys' jobs were for and what each cost, in Postgres (`docs/customer-costs.md`). */
export function postgresCustomerJobs(db: Database): CustomerJobStore {
  return {
    async add(added) {
      await db
        .insert(rows)
        .values({ id: added.id, jobId: added.job_id, accountId: added.account_id, customer: added.customer, app: added.app, createdAt: new Date(added.created_at), costUsd: added.cost_usd, failedUsd: added.failed_usd, checkAt: when(added.check_at) })
        .onConflictDoNothing();
    },
    async due(now, limit) {
      return (await db.select().from(rows).where(lte(rows.checkAt, now)).orderBy(asc(rows.checkAt)).limit(limit)).map(job);
    },
    async change(id, change) {
      await db
        .update(rows)
        .set({
          ...(change.job_id !== undefined ? { jobId: change.job_id } : {}),
          ...(change.cost_usd !== undefined ? { costUsd: change.cost_usd } : {}),
          ...(change.failed_usd !== undefined ? { failedUsd: change.failed_usd } : {}),
          ...(change.check_at !== undefined ? { checkAt: when(change.check_at) } : {}),
        })
        .where(eq(rows.id, id));
    },
    async remove(id) {
      await db.delete(rows).where(eq(rows.id, id));
    },
    async costs({ from, until, accountId }) {
      const mine = accountId === undefined ? undefined : eq(rows.accountId, accountId);
      const [sums, [first]] = await Promise.all([
        db
          .select({
            account_id: rows.accountId,
            customer: rows.customer,
            jobs: sql<number>`count(*) filter (where ${rows.costUsd} > 0)`.mapWith(Number),
            cost_usd: sql<number>`coalesce(sum(${rows.costUsd}), 0)`.mapWith(Number),
            failed_usd: sql<number>`coalesce(sum(${rows.failedUsd}), 0)`.mapWith(Number),
            pending: sql<number>`count(*) filter (where ${rows.costUsd} is null)`.mapWith(Number),
          })
          .from(rows)
          .where(and(mine, gte(rows.createdAt, from), lt(rows.createdAt, until)))
          .groupBy(rows.accountId, rows.customer)
          .orderBy(sql`4 desc, 3 desc, 6 desc, 2`),
        db.select({ at: min(rows.createdAt) }).from(rows).where(mine),
      ]);
      return { customers: sums satisfies CustomerCost[], since: first?.at?.toISOString() ?? null };
    },
    async customersOf(jobIds) {
      if (jobIds.length === 0) return {};
      const found = await db.select({ jobId: rows.jobId, customer: rows.customer }).from(rows).where(and(inArray(rows.jobId, [...jobIds]), isNotNull(rows.customer)));
      return Object.fromEntries(found.flatMap(({ jobId, customer }) => (jobId && customer !== null ? [[jobId, customer]] : [])));
    },
    async forget(accountId, customer) {
      return db.transaction(async (tx) => {
        // A generation keeps what it was asked for with, and who it was for is in that.
        await tx.update(generations).set({ request: sql`${generations.request} - 'customer'` }).where(and(eq(generations.userId, accountId), sql`${generations.request} ->> 'customer' = ${customer}`));
        return (await tx.update(rows).set({ customer: null }).where(and(eq(rows.accountId, accountId), eq(rows.customer, customer))).returning({ id: rows.id })).length;
      });
    },
  };
}
