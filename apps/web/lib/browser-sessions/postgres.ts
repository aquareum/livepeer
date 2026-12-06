import "server-only";

import { and, eq, lte, or, schema, type Database } from "@livepeer/db";

import { identitySeal } from "../data/identity";
import type { BrowserRecord, BrowserSessionStore } from "./store";

const { browserSessions: sessions } = schema;

/** Browser sessions in Postgres: a row per signed-in browser, found by one indexed read. */
export function postgresBrowserSessionStore(db: Database, secret: string): BrowserSessionStore {
  const identity = identitySeal(secret);

  const record = (row: typeof sessions.$inferSelect): BrowserRecord => ({
    id: row.id,
    tokenHash: row.tokenHash,
    userId: row.userId,
    ...identity.open(row.identitySealed, row.userId),
    role: row.role,
    operatorSource: row.operatorSource,
    builderKey: row.builderKeySealed,
    workspaceId: row.workspaceId,
    authenticatedAt: row.authenticatedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt.toISOString(),
  });

  return {
    async create(session) {
      await db.insert(sessions).values({
        id: session.id,
        tokenHash: session.tokenHash,
        userId: session.userId,
        role: session.role,
        operatorSource: session.operatorSource,
        builderKeySealed: session.builderKey,
        identitySealed: identity.seal(session),
        workspaceId: session.workspaceId,
        authenticatedAt: session.authenticatedAt ? new Date(session.authenticatedAt) : null,
        createdAt: new Date(session.createdAt),
        lastUsedAt: new Date(session.lastUsedAt),
      });
    },
    async findByTokenHash(tokenHash) {
      const [row] = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
      return row ? record(row) : null;
    },
    async touch(id, at) {
      await db.update(sessions).set({ lastUsedAt: new Date(at) }).where(eq(sessions.id, id));
    },
    async change(id, { role, operatorSource, workspaceId }) {
      return (await db.update(sessions).set({ role, operatorSource, workspaceId }).where(eq(sessions.id, id)).returning({ id: sessions.id })).length > 0;
    },
    async remove(by) {
      return (await db.delete(sessions).where("id" in by ? eq(sessions.id, by.id) : eq(sessions.userId, by.userId)).returning({ id: sessions.id })).length;
    },
    async sweep({ idleSince, vouchedBefore }) {
      await db.delete(sessions).where(or(lte(sessions.lastUsedAt, new Date(idleSince)), and(eq(sessions.operatorSource, "claim"), lte(sessions.createdAt, new Date(vouchedBefore)))));
    },
  };
}
