import "server-only";

import type { ConversationStore } from "@livepeer/api-client";

import { mockMode } from "../auth/secret";
import { storeOver } from "../data/database";
import { postgresConversationStore } from "./postgres";

const store = storeOver(postgresConversationStore);

/**
 * Where this instance keeps conversations: its database. Null in mock-only mode, where nothing made up goes
 * into the database and the API client keeps them in memory.
 */
export function conversationStore(): ConversationStore | null {
  return mockMode() ? null : store();
}
