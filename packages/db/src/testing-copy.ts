/**
 * Writes a copy of an empty database, brought to head with the committed migration files, to the path it is
 * given. Run by testing-setup.ts.
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

const file = process.argv[2];
if (!file) throw new Error("Say where to write the copy.");

const client = new PGlite();
await migrate(drizzle(client), { migrationsFolder: path.join(import.meta.dirname, "../migrations") });
const copy = await client.dumpDataDir("none");
await client.close();
await writeFile(file, Buffer.from(await copy.arrayBuffer()));
