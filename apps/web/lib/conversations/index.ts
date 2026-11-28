import "server-only";

import { CONVERSATION_IDLE_MS, type ConversationStore } from "@livepeer/api-client";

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

/** How many conversations this instance keeps, everyone's. Asked before keeping is switched off, which deletes them. */
export async function keptConversations(): Promise<number> {
  return (await conversationStore()?.count()) ?? 0;
}

/**
 * Forgets every conversation idle past the window an instance that doesn't keep chats allows. Run when the
 * operator switches keeping off, so the Privacy page is true from that moment, not only from the next read.
 */
export async function forgetIdleConversations(): Promise<number> {
  return (await conversationStore()?.forgetIdle(Date.now() - CONVERSATION_IDLE_MS)) ?? 0;
}
