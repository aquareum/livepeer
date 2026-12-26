import { readFile } from "node:fs/promises";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { inject } from "vitest";

import type { Embedded } from "./embedded";
import * as schema from "./schema";

declare module "vitest" {
  export interface ProvidedContext {
    /** Where testing-setup.ts kept its copy of an empty database at this release's schema. */
    migratedDatabase: string;
  }
}

/**
 * A real Postgres, in process and empty, at head. For tests: no Docker and no service to start. It opens from
 * the copy testing-setup.ts makes once a run, since running every migration for each test costs a second or
 * more. Close it when the test is done.
 */
export async function testDatabase(): Promise<Embedded> {
  const client = new PGlite({ loadDataDir: new Blob([await readFile(inject("migratedDatabase"))]) });
  await client.waitReady;
  return { db: drizzle(client, { schema }), client, close: () => client.close() };
}
