import type { Conversation, ConversationSummary, HistoryEntry } from "@livepeer/api-client/types";

/** The most of a conversation a message carries: more than the agent reads, few enough to stay small. */
const HISTORY_ENTRIES = 16;
const ENTRY_CHARS = 2000;

/**
 * What was said so far, to send with a message. The instance reads it only when it no longer has the
 * conversation, so the agent carries on from where the person left it.
 */
export function historyOf(conversation: Conversation): HistoryEntry[] {
  return conversation.messages
    .flatMap((message): HistoryEntry[] => {
      const text = message.role === "user" ? message.text : message.state === "done" ? message.text : null;
      return text ? [{ id: message.id, role: message.role, text: text.slice(0, ENTRY_CHARS), ...(message.role === "user" && message.attachments?.length ? { attachment_ids: message.attachments.map(({ id }) => id) } : {}), created_at: message.created_at }] : [];
    })
    .slice(-HISTORY_ENTRIES);
}

/**
 * The conversation as the instance sent it back, keeping this device's own copy of every message it already
 * had and that is finished: an instance that carried on from the history knows only the words of those.
 */
export function mergeConversation(local: Conversation, fromInstance: Conversation): Conversation {
  const kept = new Map(local.messages.filter((message) => message.role === "user" || message.state === "done").map((message) => [message.id, message]));
  return { ...fromInstance, title: local.title || fromInstance.title, messages: fromInstance.messages.map((message) => kept.get(message.id) ?? message) };
}

/** The instance's recent conversations and this device's, as one list, newest first, each once. */
export function mergeRecents(fromInstance: ReadonlyArray<ConversationSummary>, fromDevice: ReadonlyArray<ConversationSummary>, limit: number): ConversationSummary[] {
  const byId = new Map<string, ConversationSummary>();
  for (const entry of [...fromDevice, ...fromInstance]) {
    const known = byId.get(entry.id);
    if (!known || entry.updated_at > known.updated_at) byId.set(entry.id, entry);
  }
  return [...byId.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, limit);
}
