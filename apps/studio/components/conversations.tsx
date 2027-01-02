"use client";

import type { Conversation, ConversationSummary, SendMessageInput } from "@livepeer/api-client/types";
import { createContext, useContext, useMemo, useRef, useState } from "react";

import { createConversationAction } from "@/lib/actions";

export interface Conversations {
  /** Starts one. The menu lists it from then on, so nothing has to be read again for that. */
  start: (input: SendMessageInput) => Promise<Conversation>;
  /** Whether one was started here and hasn't been opened, so this device can have no copy of it to look for. */
  isUnopened: (id: string) => boolean;
  opened: (id: string) => void;
}

const ConversationsContext = createContext<Conversations | null>(null);
export const ConversationsProvider = ConversationsContext.Provider;

export function useConversations(): Conversations {
  const conversations = useContext(ConversationsContext);
  if (!conversations) throw new Error("useConversations must be used inside the shell");
  return conversations;
}

/** For the shell, which is there on every page: what the pages share, and what this visit has started. */
export function useStarted(workspace: string | null): { conversations: Conversations; started: ReadonlyArray<ConversationSummary> } {
  const [started, setStarted] = useState<ReadonlyArray<ConversationSummary>>([]);
  const unopened = useRef(new Set<string>());
  const conversations = useMemo<Conversations>(
    () => ({
      start: async (input) => {
        const conversation = await createConversationAction(workspace, input);
        const { id, title, updated_at } = conversation;
        unopened.current.add(id);
        setStarted((all) => [{ id, title, updated_at }, ...all]);
        return conversation;
      },
      isUnopened: (id) => unopened.current.has(id),
      opened: (id) => void unopened.current.delete(id),
    }),
    [workspace],
  );
  return { conversations, started };
}
