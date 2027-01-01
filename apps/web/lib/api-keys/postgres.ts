import "server-only";

import { SHARED_ACCOUNT_PREFIX, type ApiKeyRecord, type ApiKeyStore } from "@livepeer/api-client";
import { and, count, desc, eq, isNull, like, lte, notLike, or, schema, sql, type Database } from "@livepeer/db";

import { postgresSpending } from "../data/spending";

const { apiKeys } = schema;

const record = (row: typeof apiKeys.$inferSelect): ApiKeyRecord => ({
  id: row.id,
  userId: row.userId,
  workspaceId: row.workspaceId,
  label: row.label,
  prefix: row.prefix,
  tokenHash: row.tokenHash,
  createdAt: row.createdAt.toISOString(),
  lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  revokedAt: row.revokedAt?.toISOString() ?? null,
  revokedBy: row.revokedBy,
  heldAt: row.heldAt?.toISOString() ?? null,
  madeBy: row.madeBy,
  limitCredits: row.limitCredits,
  dailyLimitCredits: row.dailyLimitCredits,
  expiresAt: row.expiresAt?.toISOString() ?? null,
  models: row.models,
  previousHash: row.previousHash,
  previousUntil: row.previousUntil?.toISOString() ?? null,
  replacedAt: row.replacedAt?.toISOString() ?? null,
  firstCall: row.firstCall,
});

/** The account of a shared key. The prefix holds no character that LIKE reads as anything but itself. */
const SHARED = `${SHARED_ACCOUNT_PREFIX}%`;

/**
 * People's API keys in Postgres, a row a key. A key is found by one indexed read of its hash; the key
 * itself is never here, so a copy of the database calls nothing.
 */
export function postgresApiKeyStore(db: Database): ApiKeyStore {
  return {
    ...postgresSpending(db, "keys"),
    async change({ id, userId, change: { expiresAt, ...change } }) {
      const set = { ...change, ...(expiresAt === undefined ? {} : { expiresAt: expiresAt === null ? null : new Date(expiresAt) }) };
      const mine = and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt));
      const [row] = Object.values(set).some((value) => value !== undefined) ? await db.update(apiKeys).set(set).where(mine).returning() : await db.select().from(apiKeys).where(mine);
      return row ? record(row) : null;
    },
    async replace({ id, userId, prefix, tokenHash, until, at }) {
      // One statement, which reads the hash it puts aside, so two at once leave only the last of them and the one before it.
      const [row] = await db.update(apiKeys).set({ prefix, tokenHash, previousHash: until ? sql`${apiKeys.tokenHash}` : null, previousUntil: until ? new Date(until) : null, replacedAt: new Date(at) }).where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt))).returning();
      return row ? record(row) : null;
    },
    async insert(key) {
      await db.insert(apiKeys).values({
        id: key.id,
        userId: key.userId,
        workspaceId: key.workspaceId,
        label: key.label,
        prefix: key.prefix,
        tokenHash: key.tokenHash,
        createdAt: new Date(key.createdAt),
        lastUsedAt: key.lastUsedAt ? new Date(key.lastUsedAt) : null,
        revokedAt: key.revokedAt ? new Date(key.revokedAt) : null,
        revokedBy: key.revokedBy,
        heldAt: key.heldAt ? new Date(key.heldAt) : null,
        madeBy: key.madeBy,
        limitCredits: key.limitCredits,
        dailyLimitCredits: key.dailyLimitCredits,
        expiresAt: key.expiresAt ? new Date(key.expiresAt) : null,
        models: key.models,
        previousHash: key.previousHash,
        previousUntil: key.previousUntil ? new Date(key.previousUntil) : null,
        replacedAt: key.replacedAt ? new Date(key.replacedAt) : null,
        firstCall: key.firstCall,
      });
    },
    async findByHash(tokenHash) {
      const [row] = await db.select().from(apiKeys).where(or(eq(apiKeys.tokenHash, tokenHash), eq(apiKeys.previousHash, tokenHash)));
      return row ? record(row) : null;
    },
    async listForUser(userId) {
      return (await db.select().from(apiKeys).where(and(eq(apiKeys.userId, userId), isNull(apiKeys.workspaceId))).orderBy(desc(apiKeys.createdAt))).map(record);
    },
    async listAll(limit) {
      return (await db.select().from(apiKeys).where(notLike(apiKeys.userId, SHARED)).orderBy(desc(apiKeys.createdAt)).limit(limit)).map(record);
    },
    async listShared(limit) {
      return (await db.select().from(apiKeys).where(like(apiKeys.userId, SHARED)).orderBy(desc(apiKeys.createdAt)).limit(limit)).map(record);
    },
    async findShared(id) {
      const [row] = await db.select().from(apiKeys).where(and(eq(apiKeys.id, id), like(apiKeys.userId, SHARED)));
      return row ? record(row) : null;
    },
    async countActive(userId) {
      const [row] = await db.select({ value: count() }).from(apiKeys).where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)));
      return row?.value ?? 0;
    },
    async touch(id, at, unlessSince) {
      await db.update(apiKeys).set({ lastUsedAt: new Date(at) }).where(and(eq(apiKeys.id, id), or(isNull(apiKeys.lastUsedAt), lte(apiKeys.lastUsedAt, new Date(unlessSince)))));
    },
    async noteFirstCall(id, call) {
      // One statement, so that of two at once the one that made something stays (`tellsMore`).
      const madeNothing = or(isNull(apiKeys.firstCall), sql`${apiKeys.firstCall}->>'app' is null`, sql`${apiKeys.firstCall}->>'refused' is not null`);
      await db.update(apiKeys).set({ firstCall: call }).where(and(eq(apiKeys.id, id), call.app === null ? isNull(apiKeys.firstCall) : madeNothing));
    },
    async revoke(id, { at, by, userId }) {
      const mine = userId === undefined ? eq(apiKeys.id, id) : and(eq(apiKeys.id, id), eq(apiKeys.userId, userId));
      // One statement, so two requests never both think they revoked it. One already revoked is left as it was.
      const [revoked] = await db.update(apiKeys).set({ revokedAt: new Date(at), revokedBy: by }).where(and(mine, isNull(apiKeys.revokedAt))).returning();
      if (revoked) return record(revoked);
      const [row] = await db.select().from(apiKeys).where(mine);
      return row ? record(row) : null;
    },
    async setHeld(userId, at) {
      const rows = await db.update(apiKeys).set({ heldAt: at ? new Date(at) : null }).where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt))).returning({ id: apiKeys.id });
      return rows.length;
    },
    async deleteUser(userId) {
      await db.update(apiKeys).set({ madeBy: null }).where(eq(apiKeys.madeBy, userId));
      const rows = await db.delete(apiKeys).where(eq(apiKeys.userId, userId)).returning({ id: apiKeys.id });
      return rows.length;
    },
  };
}
