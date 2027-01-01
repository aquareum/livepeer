import "server-only";

import { and, eq, lte, ne, or, schema, type Database } from "@livepeer/db";

import { STUDIO_APP_ID } from "../agents/store";
import { identitySeal } from "../data/identity";
import type { BrowserRecord, BrowserSessionStore } from "./store";

const { agentConnections: apps, browserSessions: sessions } = schema;

/** Browser sessions in Postgres: a row per signed-in browser, found by one indexed read. */
export function postgresBrowserSessionStore(db: Database, secret: string): BrowserSessionStore {
  const identity = identitySeal(secret);

  const record = (row: typeof sessions.$inferSelect): BrowserRecord => ({
    id: row.id,
    tokenHash: row.tokenHash,
    userId: row.userId,
    label: row.label,
    ...identity.open(row.identitySealed, row.userId),
    role: row.role,
    operatorSource: row.operatorSource,
    builderKey: row.builderKeySealed,
    workspaceId: row.workspaceId,
    authenticatedAt: row.authenticatedAt?.toISOString() ?? null,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt.toISOString(),
  });

  return {
    async create(session) {
      await db.insert(sessions).values({
        id: session.id,
        tokenHash: session.tokenHash,
        userId: session.userId,
        label: session.label,
        role: session.role,
        operatorSource: session.operatorSource,
        builderKeySealed: session.builderKey,
        identitySealed: identity.seal(session),
        workspaceId: session.workspaceId,
        authenticatedAt: session.authenticatedAt ? new Date(session.authenticatedAt) : null,
        confirmedAt: session.confirmedAt ? new Date(session.confirmedAt) : null,
        createdAt: new Date(session.createdAt),
        lastUsedAt: new Date(session.lastUsedAt),
      });
    },
    async findByTokenHash(tokenHash) {
      const [row] = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
      return row ? record(row) : null;
    },
    async find(id) {
      const [row] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
      return row ? record(row) : null;
    },
    async touch(id, at) {
      await db.update(sessions).set({ lastUsedAt: new Date(at) }).where(eq(sessions.id, id));
    },
    async confirm(id, at) {
      await db.update(sessions).set({ confirmedAt: new Date(at) }).where(eq(sessions.id, id));
    },
    async change(id, { role, operatorSource, workspaceId }) {
      const found = (await db.update(sessions).set({ role, operatorSource, workspaceId }).where(eq(sessions.id, id)).returning({ id: sessions.id })).length > 0;
      // Studio is part of the instance to its people, so it is in the account they switched to here.
      if (found) await db.update(apps).set({ workspaceId }).where(and(eq(apps.browserSessionId, id), eq(apps.trustedAppId, STUDIO_APP_ID)));
      return found;
    },
    async listForUser(userId) {
      return (await db.select().from(sessions).where(eq(sessions.userId, userId))).map(record);
    },
    async remove(by) {
      const which = "id" in by ? and(eq(sessions.id, by.id), by.userId ? eq(sessions.userId, by.userId) : undefined) : and(eq(sessions.userId, by.userId), by.exceptId ? ne(sessions.id, by.exceptId) : undefined);
      return (await db.delete(sessions).where(which).returning({ id: sessions.id })).length;
    },
    async sweep({ idleSince, vouchedBefore }) {
      await db.delete(sessions).where(or(lte(sessions.lastUsedAt, new Date(idleSince)), and(eq(sessions.operatorSource, "claim"), lte(sessions.createdAt, new Date(vouchedBefore)))));
    },
  };
}
