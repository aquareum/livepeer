import "server-only";

import type { ReportReason } from "@livepeer/api-client";
import { and, count, eq, schema, sql, type Database } from "@livepeer/db";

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
});

/** Reports of results in Postgres. "One open report per person per result" is an index, as it is for characters. */
export function postgresResultReportStore(db: Database): ResultReportStore {
  const find = async (id: string): Promise<StoredResultReport | null> => {
    const [row] = await db.select().from(reports).where(eq(reports.id, id));
    return row ? stored(row) : null;
  };
  return {
    async file(report) {
      const [row] = await db
        .insert(reports)
        .values({ id: report.id, mediaId: report.mediaId, workspaceId: report.workspaceId, kind: report.kind, app: report.app, reason: report.reason, note: report.note, state: report.state, reporterId: report.reporter, createdAt: new Date(report.created_at) })
        .onConflictDoUpdate({ target: [reports.reporterId, reports.mediaId], targetWhere: sql`${reports.state} = 'open'`, set: { reason: report.reason, note: report.note } })
        .returning();
      return row ? stored(row) : report;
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
        const [row] = await tx.update(reports).set({ state: outcome }).where(and(eq(reports.id, id), eq(reports.state, "open"))).returning();
        if (!row) return null;
        if (outcome === "removed") await tx.update(reports).set({ state: "removed" }).where(and(eq(reports.mediaId, row.mediaId), eq(reports.state, "open")));
        return stored(row);
      });
    },
    async forget(userId) {
      await db.update(reports).set({ reporterId: null }).where(eq(reports.reporterId, userId));
    },
  };
}
