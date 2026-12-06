import "server-only";

import { composerDefaults, type ComposerDefaults, type MemorySettings } from "@livepeer/user-app";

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

/**
 * Whether this person's device remembers across conversations, and writes new memories (`docs/memory.md`). A
 * guest has no memory, and when preferences can't be read nothing is remembered or recalled.
 */
export async function personalMemory(): Promise<MemorySettings> {
  if (!(await getSession())) return { use: false, make: false };
  const preferences = (await (await api()).getPreferences().catch(() => null))?.data;
  return { use: preferences?.memory ?? false, make: (preferences?.memory ?? false) && (preferences?.makeMemories ?? false) };
}
