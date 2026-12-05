import "server-only";

import type { PreferenceStore } from "@livepeer/api-client";
import { eq, schema, sql, type Database } from "@livepeer/db";

const { preferences } = schema;

/**
 * People's preferences in Postgres, a row a person. A change is merged into the document in one statement,
 * so two devices changing different settings at the same moment both keep theirs.
 */
export function postgresPreferenceStore(db: Database): PreferenceStore {
  return {
    async read(userId) {
      const [row] = await db.select({ settings: preferences.settings }).from(preferences).where(eq(preferences.userId, userId));
      return row?.settings ?? null;
    },
    async merge(userId, patch, at) {
      const updatedAt = new Date(at);
      const [row] = await db
        .insert(preferences)
        .values({ userId, settings: patch, updatedAt })
        .onConflictDoUpdate({ target: preferences.userId, set: { settings: sql`${preferences.settings} || excluded.settings`, updatedAt } })
        .returning({ settings: preferences.settings });
      return row?.settings ?? patch;
    },
    async forget(userId) {
      await db.delete(preferences).where(eq(preferences.userId, userId));
    },
  };
}
