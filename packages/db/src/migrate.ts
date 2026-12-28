import { drizzle } from "drizzle-orm/node-postgres";
import { migrate as apply } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

import { MIGRATIONS_TABLE } from "./status";

/** Any number works, as long as every migration run asks for the same one. */
const LOCK = 7_316_402;

export interface MigrationResult {
  /** Migrations this run applied. Zero when the database was already current. */
  applied: number;
  /** Migrations the database has had in all. */
  total: number;
}

async function count(client: pg.Client): Promise<number> {
  const table = await client.query<{ name: string | null }>(`select to_regclass('${MIGRATIONS_TABLE}') as name`);
  if (table.rows[0]?.name == null) return 0;
  const rows = await client.query<{ total: string }>(`select count(*) as total from ${MIGRATIONS_TABLE}`);
  return Number(rows.rows[0]?.total ?? 0);
}

/**
 * Applies the migrations in `folder` that the database hasn't had. `url` must be a direct connection, not a
 * pooled one: the lock that stops two runs overlapping belongs to the session, and a transaction-mode pooler
 * gives each statement a different one. All pending migrations go in one transaction, so a failure leaves the
 * schema where it was.
 */
export async function migrate({ url, folder }: { url: string; folder: string }): Promise<MigrationResult> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK]);
    const before = await count(client);
    await apply(drizzle(client), { migrationsFolder: folder });
    const total = await count(client);
    return { applied: total - before, total };
  } finally {
    // Closing the session releases the lock, whether or not the run got as far as taking it.
    await client.end();
  }
}

/** A database name that can be written into a statement as it is: lower-case letters, digits and underscores. */
export function isDatabaseName(name: string): boolean {
  return /^[a-z_][a-z0-9_]{0,62}$/.test(name);
}

/**
 * Makes another database on the same server when it isn't there, for a service beside the app that keeps
 * its own records (the instance's own sign-in, its card payments). Nothing is put in it. Answers whether this run made it.
 */
export async function ensureDatabase({ url, name }: { url: string; name: string }): Promise<boolean> {
  if (!isDatabaseName(name)) throw new Error(`"${name}" is not a database name this makes: use lower-case letters, digits and underscores`);
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    const found = await client.query("select 1 from pg_database where datname = $1", [name]);
    if (found.rowCount) return false;
    try {
      // The name can't be a parameter here. It was checked above.
      await client.query(`create database ${name}`);
      return true;
    } catch (error) {
      // Another run made it between the look and the statement.
      if ((error as { code?: string }).code === "42P04") return false;
      throw error;
    }
  } finally {
    await client.end();
  }
}
