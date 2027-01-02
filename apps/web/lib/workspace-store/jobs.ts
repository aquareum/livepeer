import "server-only";

import { jobEntry, type Counted, type WorkspaceJob, type WorkspaceJobStore } from "@livepeer/api-client";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, schema, sql, type Database } from "@livepeer/db";

const { workspaceJobs: rows, workspaceMembers: members } = schema;

const when = (at: string | null): Date | null => (at === null ? null : new Date(at));
const job = (row: typeof rows.$inferSelect): WorkspaceJob => ({ id: row.id, job_id: row.jobId, workspace_id: row.workspaceId, user_id: row.userId, key_id: row.keyId, app: row.app, credits: row.credits, created_at: row.createdAt.toISOString(), cost_usd: row.costUsd, failed_usd: row.failedUsd, check_at: row.checkAt?.toISOString() ?? null });
const values = (added: WorkspaceJob): typeof rows.$inferInsert => ({ id: added.id, jobId: added.job_id, workspaceId: added.workspace_id, userId: added.user_id, keyId: added.key_id, app: added.app, credits: added.credits, createdAt: new Date(added.created_at), costUsd: added.cost_usd, failedUsd: added.failed_usd, checkAt: when(added.check_at) });

/** What jobs count for: what each cost once that is final, and what it was quoted at until then. */
const credits = (perUsd: number) => sql<number>`coalesce(sum(coalesce(${rows.costUsd} * ${perUsd}::numeric, ${rows.credits})), 0)::numeric(18, 4)`.mapWith(Number);
const jobs = sql<number>`count(*)`.mapWith(Number);
/** One that turned out to cost nothing is left out of what was used. */
const used = or(isNull(rows.costUsd), ne(rows.costUsd, 0));

/** Who started each of a workspace's jobs, and what each person may spend, in Postgres. */
export function postgresWorkspaceJobs(db: Database): WorkspaceJobStore {
  type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
  const person = (workspaceId: string, userId: string) => and(eq(rows.workspaceId, workspaceId), eq(rows.userId, userId));
  const member = (workspaceId: string, userId: string) => and(eq(members.workspaceId, workspaceId), eq(members.userId, userId));
  const spent = async (tx: Tx | Database, workspaceId: string, userId: string, { since, creditsPerUsd }: Counted): Promise<number> =>
    (await tx.select({ credits: credits(creditsPerUsd) }).from(rows).where(and(person(workspaceId, userId), gte(rows.createdAt, since))))[0]?.credits ?? 0;

  return {
    reserve: (added, counted) =>
      db.transaction(async (tx) => {
        const { workspace_id: workspaceId, user_id: userId } = added;
        if (userId !== null) {
          // Holding their row makes their other requests wait, so what is added up here is still so when it is written.
          const [held] = await tx.select({ limit: members.limitCredits }).from(members).where(member(workspaceId, userId)).for("update");
          if (!held) return { room: false, limit: 0, left: 0 };
          const [already] = await tx.select({ id: rows.id }).from(rows).where(eq(rows.id, added.id));
          if (held.limit !== null && !already) {
            const left = held.limit - (await spent(tx, workspaceId, userId, counted));
            if (added.credits > left) return { room: false, limit: held.limit, left: Math.max(0, left) };
          }
        }
        await tx.insert(rows).values(values(added)).onConflictDoNothing();
        return { room: true };
      }),
    async add(added) {
      await db.insert(rows).values(values(added)).onConflictDoNothing();
    },
    async spend(workspaceId, userId, counted) {
      const [held] = await db.select({ limit: members.limitCredits }).from(members).where(member(workspaceId, userId));
      return held ? { limit: held.limit, spent: await spent(db, workspaceId, userId, counted) } : null;
    },
    async setLimit(workspaceId, userId, most) {
      const changed = await db.update(members).set({ limitCredits: most }).where(member(workspaceId, userId)).returning({ id: members.userId });
      if (changed.length === 0) throw new Error("No such member.");
    },
    async limits(workspaceId) {
      const held = await db.select({ id: members.userId, limit: members.limitCredits }).from(members).where(and(eq(members.workspaceId, workspaceId), isNotNull(members.limitCredits)));
      return Object.fromEntries(held.flatMap(({ id, limit }) => (limit === null ? [] : [[id, limit]])));
    },
    async byMember(workspaceId, perUsd) {
      const key = sql<string | null>`case when ${rows.userId} is null then ${rows.keyId} end`;
      const found = await db.select({ member_id: rows.userId, key_id: key, credits: credits(perUsd), jobs, last: sql<Date>`max(${rows.createdAt})`.mapWith(rows.createdAt) }).from(rows).where(and(eq(rows.workspaceId, workspaceId), used)).groupBy(rows.userId, key).orderBy(sql`3 desc`);
      return found.map(({ last, ...row }) => ({ ...row, last_used_at: last.toISOString() }));
    },
    async usageOf(workspaceId, userId, perUsd, limit) {
      const own = and(person(workspaceId, userId), used);
      const [byApp, latest] = await Promise.all([
        db.select({ app: rows.app, credits: credits(perUsd), jobs, usd: sql<number>`coalesce(sum(${rows.costUsd}), 0)`.mapWith(Number) }).from(rows).where(own).groupBy(rows.app).orderBy(sql`2 desc`),
        db.select().from(rows).where(own).orderBy(desc(rows.createdAt)).limit(limit),
      ]);
      const total = (of: (row: (typeof byApp)[number]) => number) => byApp.reduce((sum, row) => sum + of(row), 0);
      return {
        summary: { credits: Number(total((row) => row.credits).toFixed(4)), wholesale: { amount: total((row) => row.usd).toFixed(6), currency: "USD" }, jobs: total((row) => row.jobs), by_app: byApp.map(({ app, credits: each, jobs: count }) => ({ app, credits: each, jobs: count })) },
        entries: latest.map((row) => jobEntry(job(row), perUsd)),
      };
    },
    async startedBy(userId, jobIds) {
      if (jobIds.length === 0) return new Set();
      return new Set((await db.select({ id: rows.jobId }).from(rows).where(and(eq(rows.userId, userId), inArray(rows.jobId, [...jobIds])))).flatMap(({ id }) => id ?? []));
    },
    async forget(userId) {
      await db.update(rows).set({ userId: null }).where(eq(rows.userId, userId));
    },
    async due(now, limit) {
      return (await db.select().from(rows).where(lte(rows.checkAt, now)).orderBy(asc(rows.checkAt)).limit(limit)).map(job);
    },
    async change(id, change) {
      await db.update(rows).set({
        ...(change.job_id !== undefined ? { jobId: change.job_id } : {}),
        ...(change.cost_usd !== undefined ? { costUsd: change.cost_usd } : {}),
        ...(change.failed_usd !== undefined ? { failedUsd: change.failed_usd } : {}),
        ...(change.check_at !== undefined ? { checkAt: when(change.check_at) } : {}),
      }).where(eq(rows.id, id));
    },
    async remove(id) {
      await db.delete(rows).where(eq(rows.id, id));
    },
  };
}
