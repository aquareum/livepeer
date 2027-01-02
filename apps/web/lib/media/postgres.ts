import "server-only";

import type { UploadRecord, UploadRecords } from "@livepeer/api-client";
import { and, asc, count, desc, eq, isNull, lt, or, schema, sum, type Database } from "@livepeer/db";

const { mediaFiles: files } = schema;

const record = (row: typeof files.$inferSelect): UploadRecord => ({
  id: row.id,
  media_id: row.mediaId,
  user_id: row.userId,
  workspace_id: row.workspaceId,
  kind: row.kind,
  content_type: row.contentType,
  size_bytes: row.sizeBytes,
  title: row.title,
  aspect: row.aspect,
  object_key: row.objectKey,
  state: row.state,
  source: row.source,
  app: row.app,
  prompt: row.prompt,
  clip: row.clip as UploadRecord["clip"],
  shared_at: row.sharedAt?.toISOString() ?? null,
  created_at: row.createdAt.toISOString(),
  expires_at: row.expiresAt.toISOString(),
});

const values = (entry: UploadRecord): typeof files.$inferInsert => ({ id: entry.id, mediaId: entry.media_id, userId: entry.user_id, workspaceId: entry.workspace_id, kind: entry.kind, contentType: entry.content_type, sizeBytes: entry.size_bytes, title: entry.title, aspect: entry.aspect, objectKey: entry.object_key, state: entry.state, source: entry.source, app: entry.app, prompt: entry.prompt, clip: entry.clip, sharedAt: entry.shared_at ? new Date(entry.shared_at) : null, createdAt: new Date(entry.created_at), expiresAt: new Date(entry.expires_at) });

/** Upload tickets and the files they became, in Postgres: a ticket asked of one server is good on the next. */
export function postgresUploadRecords(db: Database): UploadRecords {
  return {
    async insert(entry) {
      await db.insert(files).values(values(entry));
    },
    async insertOnce(entry) {
      await db.insert(files).values(values(entry)).onConflictDoNothing({ target: files.id });
      return (await this.find(entry.id)) ?? entry;
    },
    async find(id) {
      const [row] = await db.select().from(files).where(eq(files.id, id));
      return row ? record(row) : null;
    },
    async findStoredMedia(mediaId) {
      const [row] = await db.select().from(files).where(and(eq(files.mediaId, mediaId), eq(files.state, "stored")));
      return row ? record(row) : null;
    },
    async markStored(id) {
      await db.update(files).set({ state: "stored" }).where(eq(files.id, id));
      return this.find(id);
    },
    async setClip(id, clip) {
      await db.update(files).set({ clip }).where(eq(files.id, id));
    },
    async setShared(mediaId, at) {
      await db.update(files).set({ sharedAt: at ? new Date(at) : null }).where(eq(files.mediaId, mediaId));
    },
    async listAddedBy(userId) {
      return (await db.select().from(files).where(and(eq(files.state, "stored"), eq(files.userId, userId)))).map(record);
    },
    async listStored(account) {
      // Someone's own workspace has their id, and holds what they sent before there were workspaces too.
      const library = account.workspaceId ?? account.userId;
      const whose = or(eq(files.workspaceId, library), and(isNull(files.workspaceId), eq(files.userId, library)));
      return (await db.select().from(files).where(and(eq(files.state, "stored"), whose)).orderBy(desc(files.createdAt))).map(record);
    },
    async abandoned(now, limit) {
      return (await db.select().from(files).where(and(eq(files.state, "pending"), lt(files.expiresAt, now))).orderBy(asc(files.expiresAt)).limit(limit)).map(record);
    },
    async stored() {
      const [kept] = await db.select({ files: count(), bytes: sum(files.sizeBytes) }).from(files).where(eq(files.state, "stored"));
      return { files: kept?.files ?? 0, bytes: Number(kept?.bytes ?? 0) };
    },
    async delete(id) {
      await db.delete(files).where(eq(files.id, id));
    },
  };
}
