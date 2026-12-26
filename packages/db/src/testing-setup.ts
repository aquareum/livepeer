import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import type { TestProject } from "vitest/node";

import type {} from "./testing";

/**
 * Vitest's global setup for a package whose tests use a database: makes one at this release's schema, once a
 * run, for testDatabase() to open copies of. Node makes it in a process of its own, because Vitest looks for
 * a setup file's packages in the package under test, which needn't have them.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const dir = await mkdtemp(path.join(tmpdir(), "livepeer-test-database-"));
  const file = path.join(dir, "migrated.tar");
  await promisify(execFile)(process.execPath, [path.join(import.meta.dirname, "testing-copy.ts"), file]);
  project.provide("migratedDatabase", file);
  return () => rm(dir, { recursive: true, force: true });
}
