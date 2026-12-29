"use server";

import { GenerationRefused, NotAllowed, NotAvailable, type Conversation } from "@livepeer/api-client";

import { consoleChat } from ".";

/** The longest message taken. The field stops there too. */
const LONGEST = 2000;

/** Sends a message to the console's chat, in a new conversation when `id` is null. `from` is the page it is beside. */
export async function askChatAction(id: string | null, text: string, from: string): Promise<{ conversation: Conversation } | { refused: string }> {
  const client = await consoleChat(String(from));
  const words = String(text).trim().slice(0, LONGEST);
  if (!words) return { refused: "Write something first." };
  const input = { text: words, app: null, aspect: "16:9" as const, duration_seconds: 5 };
  try {
    const conversation = (id === null ? await client.createConversation(input) : await client.sendMessage(String(id), input)).data;
    return conversation ? { conversation } : { refused: "This chat isn’t here any more. Start a new one." };
  } catch (cause) {
    // Said in words the person can act on. Anything else is said by the screen, and is in the log.
    if (cause instanceof NotAvailable || cause instanceof GenerationRefused || cause instanceof NotAllowed) return { refused: cause.message };
    throw cause;
  }
}

export async function deleteChatAction(id: string): Promise<void> {
  await (await consoleChat()).deleteConversation(String(id));
}
