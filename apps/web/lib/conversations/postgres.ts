import "server-only";

import type { ConversationRecord, ConversationStore } from "@livepeer/api-client";
import { and, count, desc, eq, inArray, isNotNull, isNull, lt, ne, or, schema, type Database } from "@livepeer/db";

const { conversations } = schema;

/**
 * Conversations in Postgres, a row each, kept whole as the API client shapes them. A change is made inside a
 * transaction that locks the row first, so the model finishing a turn and a new message arriving at the same
 * moment are taken one after the other.
 */
export function postgresConversationStore(db: Database): ConversationStore {
  const row = (record: ConversationRecord) => ({ userId: record.owner.userId, workspaceId: record.owner.workspace?.scope ?? null, place: record.place ?? null, title: record.title, updatedAt: new Date(record.updatedAt), record });
  return {
    async get(id) {
      const [found] = await db.select({ record: conversations.record }).from(conversations).where(eq(conversations.id, id));
      return (found?.record as ConversationRecord | undefined) ?? null;
    },
    async put(record) {
      const values = row(record);
      await db.insert(conversations).values({ id: record.id, ...values }).onConflictDoUpdate({ target: conversations.id, set: values });
    },
    async update(id, change) {
      return db.transaction(async (tx) => {
        const [found] = await tx.select({ record: conversations.record }).from(conversations).where(eq(conversations.id, id)).for("update");
        if (!found) return null;
        const record = found.record as ConversationRecord;
        change(record);
        await tx.update(conversations).set(row(record)).where(eq(conversations.id, id));
        return record;
      });
    },
    async list({ userId, workspaceId, place = "studio" }) {
      // Someone's own workspace has their id, and holds the chats from before there were workspaces too.
      const account = workspaceId === null || workspaceId === userId ? or(isNull(conversations.workspaceId), eq(conversations.workspaceId, userId)) : eq(conversations.workspaceId, workspaceId);
      const rows = await db
        .select({ id: conversations.id, title: conversations.title, updatedAt: conversations.updatedAt })
        .from(conversations)
        .where(and(eq(conversations.userId, userId), account, place === "console" ? isNotNull(conversations.place) : or(isNull(conversations.place), ne(conversations.place, "console"))))
        .orderBy(desc(conversations.updatedAt));
      return rows.map((entry) => ({ id: entry.id, title: entry.title, updated_at: entry.updatedAt.toISOString() }));
    },
    async delete(id) {
      return (await db.delete(conversations).where(eq(conversations.id, id)).returning({ id: conversations.id })).length > 0;
    },
    async forget(userId, workspaces = []) {
      return (await db.delete(conversations).where(or(eq(conversations.userId, userId), inArray(conversations.workspaceId, [...workspaces]))).returning({ id: conversations.id })).length;
    },
    async count() {
      const [row] = await db.select({ total: count() }).from(conversations);
      return row?.total ?? 0;
    },
    async forgetIdle(before) {
      return (await db.delete(conversations).where(lt(conversations.updatedAt, new Date(before))).returning({ id: conversations.id })).length;
    },
  };
}
