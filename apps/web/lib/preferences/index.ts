import "server-only";

import { createPreferences, type KeptPreferences } from "@livepeer/api-client";

import { mockMode } from "../auth/secret";
import { storeOver } from "../data/database";
import { postgresPreferenceStore } from "./postgres";

const store = storeOver(postgresPreferenceStore);

/**
 * People's preferences (`docs/preferences.md`), kept in the instance's database. Null in mock-only mode,
 * where they are the mock's and nothing made up goes into the database.
 */
export function preferences(): KeptPreferences | null {
  return mockMode() ? null : createPreferences({ store: store() });
}
