import "server-only";

import type { GenerationStore } from "@livepeer/api-client";

import { mockMode } from "../auth/secret";
import { storeOver } from "../data/database";
import { postgresGenerationStore } from "./postgres";

const store = storeOver(postgresGenerationStore);

/** Where this instance keeps generations: its database. Null in mock-only mode, where nothing made up goes into the database. */
export function generationStore(): GenerationStore | null {
  return mockMode() ? null : store();
}
