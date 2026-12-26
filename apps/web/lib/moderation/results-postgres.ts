import "server-only";

import type { ReportReason } from "@livepeer/api-client";
import { and, count, eq, isNull, schema, sql, type Database } from "@livepeer/db";

import type { ResultReportStore, StoredResultReport } from "./results";

const { resultReports: reports } = schema;

const stored = (row: typeof reports.$inferSelect): StoredResultReport => ({
  id: row.id,
  mediaId: row.mediaId,
  workspaceId: row.workspaceId,
  kind: row.kind,
  app: row.app,
  reason: row.reason as ReportReason,
  note: row.note,
  created_at: row.createdAt.toISOString(),
  state: row.state,
  reporter: row.reporterId,
  key: row.keyName,
  end_user: row.endUser || null,
  reply: row.reply,
  asked: row.asked,
});

/** Reports of results in Postgres. "One open report per person per result" is an index, as it is for characters; an app's users count one by one. */
export function postgresResultReportStore(db: Database): ResultReportStore {
  const find = async (id: string): Promise<StoredResultReport | null> => {
    const [row] = await db.select().from(reports).where(eq(reports.id, id));
    return row ? stored(row) : null;
  };
  return {
    async file(report, limit) {
      return db.transaction(async (tx) => {
        if (limit !== null && report.reporter !== null) {
          // One person's reports are taken one after the other, so two at once can't both be the last allowed.
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`result_reports:${report.reporter}`}, 0))`);
          const own = and(eq(reports.reporterId, report.reporter), eq(reports.state, "open"));
          const [same] = await tx.select({ id: reports.id }).from(reports).where(and(own, eq(reports.mediaId, report.mediaId), eq(reports.endUser, report.end_user ?? "")));
          const [held] = await tx.select({ open: count() }).from(reports).where(and(own, isNull(reports.keyName)));
          if (!same && (held?.open ?? 0) >= limit) return null;
        }
        const [row] = await tx
          .insert(reports)
          .values({ id: report.id, mediaId: report.mediaId, workspaceId: report.workspaceId, kind: report.kind, app: report.app, reason: report.reason, note: report.note, state: report.state, reporterId: report.reporter, keyName: report.key, endUser: report.end_user ?? "", reply: report.reply, asked: report.asked, createdAt: new Date(report.created_at) })
          .onConflictDoUpdate({ target: [reports.reporterId, reports.mediaId, reports.endUser], targetWhere: sql`${reports.state} = 'open'`, set: { reason: report.reason, note: report.note } })
          .returning();
        return row ? stored(row) : report;
      });
    },
    find,
    async all() {
      return (await db.select().from(reports)).map(stored);
    },
    async waiting() {
      const [row] = await db.select({ open: count() }).from(reports).where(eq(reports.state, "open"));
      return row?.open ?? 0;
    },
    async decide(id, outcome) {
      return db.transaction(async (tx) => {
        const [row] = await tx.update(reports).set({ state: outcome, reply: null, asked: null }).where(and(eq(reports.id, id), eq(reports.state, "open"))).returning();
        if (!row) return null;
        if (outcome === "removed") await tx.update(reports).set({ state: "removed" }).where(and(eq(reports.mediaId, row.mediaId), eq(reports.state, "open")));
        return stored(row);
      });
    },
    async forget(userId) {
      // Each open one lets go of its person, whom the index tells apart: no two rows without one clash, since null is never equal to null.
      await db.update(reports).set({ reporterId: null, keyName: null, endUser: "", reply: null, asked: null }).where(eq(reports.reporterId, userId));
    },
  };
}
