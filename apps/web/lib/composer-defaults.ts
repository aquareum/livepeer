import "server-only";

import { composerDefaults, type ComposerDefaults } from "@livepeer/user-app";

import { api } from "./api";
import { getSession } from "./auth/session";

/**
 * What this person's composers start from. A guest has no preferences, and preferences that can't be read
 * must not keep a page from opening: both start at 16:9 and 5 seconds, with Enter sending.
 */
export async function personalComposerDefaults(): Promise<ComposerDefaults> {
  if (!(await getSession())) return composerDefaults(null);
  const preferences = await (await api()).getPreferences().catch(() => null);
  return composerDefaults(preferences?.data ?? null);
}
