import "server-only";

import { TYPICAL_OF, middle, payerOf, type GenerationChange, type GenerationRecord, type GenerationStore } from "@livepeer/api-client";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, min, notInArray, or, schema, sql, type Database } from "@livepeer/db";

const { generations: rows } = schema;

const iso = (at: Date | null): string | null => at?.toISOString() ?? null;
const date = (at: string | null): Date | null => (at === null ? null : new Date(at));

const record = (row: typeof rows.$inferSelect): GenerationRecord => ({
  id: row.id,
  user_id: row.userId,
  workspace_id: row.workspaceId,
  api_key_id: row.apiKeyId,
  app: row.app,
  job_id: row.jobId,
  submission: row.submission as GenerationRecord["submission"],
  profile: row.profile,
  request: row.request as GenerationRecord["request"],
  inputs: row.inputs as GenerationRecord["inputs"],
  handed: row.handed as GenerationRecord["handed"],
  state: row.state,
  failure_code: row.failureCode as GenerationRecord["failure_code"],
  paid: row.paid,
  media_id: row.mediaId,
  result_expires_at: iso(row.resultExpiresAt),
  checked_at: iso(row.checkedAt),
  collecting_until: iso(row.collectingUntil),
  created_at: row.createdAt.toISOString(),
  started_at: iso(row.startedAt),
  ended_at: iso(row.endedAt),
  settle_at: iso(row.settleAt),
  given_back_at: iso(row.givenBackAt),
  notice_at: iso(row.noticeAt),
  notice_failures: row.noticeFailures,
  held_at: iso(row.heldAt),
  sent_at: iso(row.sentAt),
});

const changed = (change: GenerationChange): Partial<typeof rows.$inferInsert> => ({
  ...(change.held_at !== undefined ? { heldAt: date(change.held_at) } : {}),
  ...(change.sent_at !== undefined ? { sentAt: date(change.sent_at) } : {}),
  ...(change.job_id !== undefined ? { jobId: change.job_id } : {}),
  ...(change.job_id ? { heldAt: null } : {}),
  ...(change.state !== undefined ? { state: change.state } : {}),
  ...(change.failure_code !== undefined ? { failureCode: change.failure_code } : {}),
  ...(change.handed !== undefined ? { handed: change.handed } : {}),
  ...(change.paid !== undefined ? { paid: change.paid } : {}),
  ...(change.media_id !== undefined ? { mediaId: change.media_id } : {}),
  ...(change.result_expires_at !== undefined ? { resultExpiresAt: date(change.result_expires_at) } : {}),
  ...(change.checked_at !== undefined ? { checkedAt: date(change.checked_at) } : {}),
  ...(change.collecting_until !== undefined ? { collectingUntil: date(change.collecting_until) } : {}),
  ...(change.started_at !== undefined ? { startedAt: date(change.started_at) } : {}),
  ...(change.ended_at !== undefined ? { endedAt: date(change.ended_at) } : {}),
  ...(change.settle_at !== undefined ? { settleAt: date(change.settle_at) } : {}),
  ...(change.given_back_at !== undefined ? { givenBackAt: date(change.given_back_at) } : {}),
  ...(change.notice_at !== undefined ? { noticeAt: date(change.notice_at) } : {}),
  ...(change.notice_failures !== undefined ? { noticeFailures: change.notice_failures } : {}),
});

const open = inArray(rows.state, ["queued", "running"]);
const inLine = and(eq(rows.state, "queued"), isNotNull(rows.heldAt));
const sent = and(open, isNull(rows.heldAt));
const sentAt = sql`coalesce(${rows.sentAt}, ${rows.createdAt})`;
const sentSince = (since: Date) => sql`${sentAt} >= ${since.toISOString()}::timestamptz`;
const holdsSession = sql`jsonb_exists(${rows.submission}, 'max_duration_s')`;

/** `payerOf`, as the database works it out. */
const payer = sql<string>`coalesce(${rows.workspaceId}, ${rows.userId})`;

/** Generations in Postgres: one started on one server is followed, and its result copied, by any other. */
export function postgresGenerationStore(db: Database): GenerationStore {
  const owned = (userId: string, workspaceId: string | null) => and(eq(rows.userId, userId), eq(payer, workspaceId ?? userId));
  return {
    async insert(entry, limit) {
      return db.transaction(async (tx) => {
        // One person’s starts in an account are taken one after the other, so two at once can't both be the last allowed.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`generations:${payerOf(entry)}:${entry.user_id}`}, 0))`);
        const [same] = await tx.select({ id: rows.id }).from(rows).where(eq(rows.id, entry.id));
        if (same) return "taken";
        const [held] = await tx.select({ total: count() }).from(rows).where(and(open, owned(entry.user_id, entry.workspace_id)));
        if ((held?.total ?? 0) >= limit) return "full";
        await tx.insert(rows).values({ id: entry.id, userId: entry.user_id, workspaceId: entry.workspace_id, apiKeyId: entry.api_key_id, app: entry.app, submission: entry.submission, profile: entry.profile, request: entry.request, inputs: entry.inputs, state: entry.state, createdAt: new Date(entry.created_at), ...changed(entry) });
        return "placed";
      });
    },
    async get(id) {
      const [row] = await db.select().from(rows).where(eq(rows.id, id));
      return row ? record(row) : null;
    },
    async list(account, filter) {
      const whose = owned(account.userId, account.workspaceId);
      return (await db.select().from(rows).where(filter.open ? and(open, whose) : whose).orderBy(desc(rows.createdAt)).limit(filter.limit)).map(record);
    },
    async change(id, change) {
      const values = changed(change);
      if (Object.keys(values).length > 0) await db.update(rows).set(values).where(and(eq(rows.id, id), open));
      return this.get(id);
    },
    async claim(id, now, until) {
      const free = or(isNull(rows.collectingUntil), lt(rows.collectingUntil, now));
      return (await db.update(rows).set({ collectingUntil: until }).where(and(eq(rows.id, id), open, free)).returning({ id: rows.id })).length > 0;
    },
    async takeFromLine(now, which) {
      const chosen = !which ? undefined : "id" in which ? eq(rows.id, which.id) : which.exceptPayers.length > 0 ? notInArray(payer, [...which.exceptPayers]) : undefined;
      // `skip locked`, so two taking at once never take the same one.
      const next = db.select({ id: rows.id }).from(rows).where(and(inLine, chosen)).orderBy(asc(rows.heldAt)).limit(1).for("update", { skipLocked: true });
      const [taken] = await db.update(rows).set({ heldAt: null, sentAt: now, checkedAt: now }).where(inArray(rows.id, next)).returning();
      return taken ? record(taken) : null;
    },
    async putBackInLine(id) {
      await db.update(rows).set({ heldAt: sql`${rows.createdAt}`, sentAt: null }).where(and(eq(rows.id, id), open, isNull(rows.jobId)));
    },
    async hasLine() {
      return (await db.select({ id: rows.id }).from(rows).where(inLine).limit(1)).length > 0;
    },
    async unaskedSessions(now, since, limit) {
      const asked = sql`coalesce(${rows.checkedAt}, ${sentAt})`;
      const runs = sql`${sentAt} + (${rows.submission}->>'max_duration_s')::int * interval '1 second' > ${now.toISOString()}::timestamptz`;
      return (await db.select().from(rows).where(and(sent, isNotNull(rows.jobId), holdsSession, runs, sql`${asked} < ${since.toISOString()}::timestamptz`)).orderBy(asked).limit(limit)).map(record);
    },
    async letGoOfAll() {
      await db.update(rows).set({ collectingUntil: null }).where(and(open, isNotNull(rows.collectingUntil)));
    },
    async unattended(since, limit, userIds) {
      const whose = userIds ? and(isNull(rows.workspaceId), inArray(rows.userId, [...userIds])) : undefined;
      return (await db.select().from(rows).where(and(sent, whose, or(isNull(rows.checkedAt), lt(rows.checkedAt, since)))).orderBy(sql`${rows.checkedAt} asc nulls first`).limit(limit)).map(record);
    },
    async takeNotices(userId, { now, until, endedSince, limit }) {
      // `skip locked`, so two servers taking at once share the work out and never take the same one.
      const due = db.select({ id: rows.id }).from(rows).where(and(eq(rows.userId, userId), inArray(rows.state, ["succeeded", "failed"]), lte(rows.noticeAt, now), gte(rows.endedAt, endedSince))).orderBy(asc(rows.noticeAt)).limit(limit).for("update", { skipLocked: true });
      return (await db.update(rows).set({ noticeAt: until }).where(inArray(rows.id, due)).returning()).map(record);
    },
    async noticed(id, change) {
      await db.update(rows).set(changed(change)).where(eq(rows.id, id));
    },
    async toSettle(now, limit) {
      return (await db.select().from(rows).where(and(eq(rows.state, "failed"), lte(rows.settleAt, now))).orderBy(asc(rows.settleAt)).limit(limit)).map(record);
    },
    async settle(id, change) {
      await db.update(rows).set(changed(change)).where(eq(rows.id, id));
    },
    async givenBackSince(userId, since) {
      const [given] = await db.select({ total: count() }).from(rows).where(and(eq(rows.userId, userId), gte(rows.givenBackAt, since)));
      return given?.total ?? 0;
    },
    async forgetFailed(before) {
      return (await db.delete(rows).where(and(eq(rows.state, "failed"), isNull(rows.settleAt), lt(rows.endedAt, before))).returning({ id: rows.id })).length;
    },
    async typicalMs(app) {
      const recent = await db.select({ startedAt: rows.startedAt, endedAt: rows.endedAt }).from(rows).where(and(eq(rows.app, app), eq(rows.state, "succeeded"), isNotNull(rows.startedAt), isNotNull(rows.endedAt))).orderBy(desc(rows.createdAt)).limit(TYPICAL_OF);
      return middle(recent.map((row) => (row.endedAt?.getTime() ?? 0) - (row.startedAt?.getTime() ?? 0)));
    },
    async discard(id) {
      return (await db.delete(rows).where(and(eq(rows.id, id), isNull(rows.jobId))).returning({ id: rows.id })).length > 0;
    },
    async deleteMade(mediaId) {
      await db.delete(rows).where(eq(rows.mediaId, mediaId));
    },
    async forget(userId, workspaces = [], left = []) {
      const unshared = or(isNull(rows.mediaId), notInArray(rows.mediaId, [...left]));
      return (await db.delete(rows).where(or(inArray(payer, [userId, ...workspaces]), and(eq(rows.userId, userId), unshared))).returning({ id: rows.id })).length;
    },
    // Only these columns are read for the operator: never the request, what was sent, or whose it is.
    async outcomeOf(jobId) {
      const [row] = await db.select({ state: rows.state, failureCode: rows.failureCode, endedAt: rows.endedAt, settleAt: rows.settleAt, givenBackAt: rows.givenBackAt }).from(rows).where(eq(rows.jobId, jobId)).limit(1);
      return row ? { job_id: jobId, state: row.state, failure_code: row.failureCode as GenerationRecord["failure_code"], ended_at: iso(row.endedAt), settle_at: iso(row.settleAt), given_back_at: iso(row.givenBackAt) } : null;
    },
    async tally(lostSince) {
      const [waiting] = await db.select({ total: count(), first: min(rows.resultExpiresAt) }).from(rows).where(and(open, isNotNull(rows.resultExpiresAt)));
      const [lost] = await db.select({ total: count() }).from(rows).where(and(eq(rows.state, "failed"), eq(rows.failureCode, "result_lost"), gte(rows.endedAt, lostSince)));
      return { to_collect: waiting?.total ?? 0, collect_by: iso(waiting?.first ?? null), lost: lost?.total ?? 0 };
    },
    async underWay(since, only) {
      const [found] = await db.select({ total: count() }).from(rows).where(and(sent, sentSince(since), only ? holdsSession : undefined));
      return found?.total ?? 0;
    },
  };
}
