import "server-only";

import { createCharacters, picturesOver, type Characters } from "@livepeer/api-client";

import { mockMode } from "../auth/secret";
import { storeOver } from "../data/database";
import { instanceMedia } from "../media";
import { postgresCharacterStore } from "./postgres";

const store = storeOver(postgresCharacterStore);

/**
 * The characters people make (`docs/characters.md`), kept in the instance's database. Null in mock-only
 * mode, where characters are the sample cast and nothing made up goes into the database.
 */
export function characters(): Characters | null {
  return mockMode() ? null : createCharacters({ store: store(), pictures: picturesOver(instanceMedia) });
}

/** A person was suspended (`held`) or resumed: what they shared is hidden from everyone else, or shown again. */
export async function holdCharacters(userId: string, held: boolean): Promise<void> {
  const kept = characters();
  if (kept) await (held ? kept.hold(userId) : kept.release(userId));
}
