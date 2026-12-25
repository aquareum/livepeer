import "server-only";

import type { KeyNoticeAddress, KeyNoticeStore } from "@livepeer/api-client";
import { and, eq, isNotNull, isNull, lte, or, schema, type Database } from "@livepeer/db";

import { seal, unseal } from "../auth/seal";

const { apiKeyNotices: rows, generations } = schema;

/**
 * Where shared keys' apps are told, a row a key, with the address and its signing secret sealed with
 * SESSION_SECRET. One that no longer opens (the secret changed, which ends every key too) is no address.
 */
export function postgresKeyNoticeStore(db: Database, secret: string): KeyNoticeStore {
  const opened = (row: typeof rows.$inferSelect): KeyNoticeAddress | null => {
    const kept = unseal<Pick<KeyNoticeAddress, "url" | "secret">>(row.addressSealed, secret);
    return kept && { keyId: row.keyId, accountId: row.accountId, ...kept };
  };
  return {
    async addresses() {
      return (await db.select().from(rows)).flatMap((row) => opened(row) ?? []);
    },
    async has(accountId) {
      return (await db.select({ id: rows.keyId }).from(rows).where(eq(rows.accountId, accountId)).limit(1)).length > 0;
    },
    async states() {
      return Object.fromEntries((await db.select().from(rows)).map((row) => [row.keyId, { host: row.host, last_at: row.lastAt?.toISOString() ?? null, problem: row.problem }]));
    },
    async put({ keyId, accountId, url, secret: signing }, host) {
      const values = { accountId, host, addressSealed: seal({ url, secret: signing }, secret), lastAt: null, problem: null, testedAt: null };
      await db.insert(rows).values({ keyId, ...values }).onConflictDoUpdate({ target: rows.keyId, set: values });
    },
    async remove(keyId) {
      await db.transaction(async (tx) => {
        const [gone] = await tx.delete(rows).where(eq(rows.keyId, keyId)).returning({ accountId: rows.accountId });
        if (gone) await tx.update(generations).set({ noticeAt: null }).where(and(eq(generations.userId, gone.accountId), isNotNull(generations.noticeAt)));
      });
    },
    async noted(keyId, at, problem) {
      await db.update(rows).set({ lastAt: new Date(at), problem }).where(eq(rows.keyId, keyId));
    },
    async claimTest(keyId, at, unlessSince) {
      const [row] = await db.update(rows).set({ testedAt: new Date(at) }).where(and(eq(rows.keyId, keyId), or(isNull(rows.testedAt), lte(rows.testedAt, new Date(unlessSince))))).returning();
      return row ? opened(row) : null;
    },
  };
}
