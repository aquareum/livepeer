import "server-only";

import type { CharacterReport } from "@livepeer/api-client";

import { moderation } from "../moderation";
import { operatorApi } from "./client";
import { namesOf } from "./users";

/**
 * The Reports queue as the console shows it. Whoever made a kept character is named from sign-in as the page
 * is drawn, for an operator only: the instance keeps their id and never their name.
 */
export async function reportsForConsole(): Promise<CharacterReport[]> {
  const client = await operatorApi();
  return moderation().reportsWithMakers((ids) => namesOf(client, ids));
}
