"use server";

import { GenerationRefused, NotAllowed, NotAvailable, type Conversation } from "@livepeer/api-client";

import { alerts } from "../alerts";
import { requireOperator } from "../operator/client";
import { agentFindings } from "../team-agents/findings";
import { FindingRefused } from "../team-agents/refused";
import { consoleChat } from ".";
import { CHANGE_ANSWERED, changeIn, requestId, withAnswers } from "./offered";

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
    return conversation ? { conversation: await withAnswers(conversation) } : { refused: "This chat isn’t here any more. Start a new one." };
  } catch (cause) {
    // Said in words the person can act on. Anything else is said by the screen, and is in the log.
    if (cause instanceof NotAvailable || cause instanceof GenerationRefused || cause instanceof NotAllowed) return { refused: cause.message };
    throw cause;
  }
}

export async function deleteChatAction(id: string): Promise<void> {
  await (await consoleChat()).deleteConversation(String(id));
}

/** Notes that someone decided against a change the chat offered. */
export async function declineChatChangeAction({ chat, message }: { chat: string; message: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const declined = (await (await consoleChat()).settleChange(String(chat), String(message), "declined")).data;
  return declined ? { ok: true } : { ok: false, error: CHANGE_ANSWERED };
}

/**
 * Puts a change the chat offered to the team, for someone whose role doesn't allow it. It waits in Alerts for someone who
 * may make it, with how it was asked for. Nothing is changed by sending it.
 */
export async function sendChatChangeAction(at: { chat: string; message: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const { session } = await requireOperator();
  const [chat, message] = [String(at.chat), String(at.message)];
  const client = await consoleChat();
  const conversation = (await client.getConversation(chat)).data;
  if (!conversation || !changeIn(conversation, message)) return { ok: false, error: CHANGE_ANSWERED };
  const sent = (await client.settleChange(chat, message, "sent")).data;
  if (!sent) return { ok: false, error: CHANGE_ANSWERED };
  const asked = conversation.messages[conversation.messages.findIndex(({ id }) => id === message) - 1];
  try {
    alerts().agentFound(await agentFindings().request({ userId: session.userId, name: session.name }, { change: sent.change, target: sent.target, amount: sent.amount }, asked?.role === "user" ? asked.text : "", requestId(message)));
    return { ok: true };
  } catch (cause) {
    await client.settleChange(chat, message, "waiting");
    if (cause instanceof FindingRefused) return { ok: false, error: cause.message };
    throw cause;
  }
}
