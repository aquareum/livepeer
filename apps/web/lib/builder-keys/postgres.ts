import "server-only";

import type { BuilderKeyStore } from "@livepeer/api-client";
import { eq, schema, type Database } from "@livepeer/db";

import { seal, unseal } from "../auth/seal";

const { builderKeys } = schema;

/**
 * People's engine keys in Postgres, one row a person, the key sealed with SESSION_SECRET as a session cookie
 * holds it. A copy of the database runs nothing. A key that no longer opens (the secret changed) reads as
 * none, and sign-in issues another.
 */
export function postgresBuilderKeyStore(db: Database, secret: string): BuilderKeyStore {
  return {
    async get(userId) {
      const [row] = await db.select().from(builderKeys).where(eq(builderKeys.userId, userId));
      const token = row ? unseal<string>(row.keySealed, secret) : null;
      return row && token ? { keyId: row.keyId, token } : null;
    },
    async put(userId, key) {
      const values = { keyId: key.keyId, keySealed: seal(key.token, secret), issuedAt: new Date() };
      await db.insert(builderKeys).values({ userId, ...values }).onConflictDoUpdate({ target: builderKeys.userId, set: values });
    },
    async delete(userId) {
      await db.delete(builderKeys).where(eq(builderKeys.userId, userId));
    },
  };
}
