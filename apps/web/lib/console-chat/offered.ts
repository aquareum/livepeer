import "server-only";

import type { ChangeOffer, Conversation } from "@livepeer/api-client";

import { agentFindings } from "../team-agents/findings";

export const CHANGE_ANSWERED = "This was answered already, or it waited too long. Ask for it again.";

/** What one sent to the team is kept under, so that its answer is found from the message it was asked in. */
export const requestId = (message: string): string => `ask_${message}`;

/** The change a message offers, while it waits. */
export function changeIn(conversation: Conversation | null, id: string): ChangeOffer | null {
  const message = conversation?.messages.find((entry) => entry.id === id);
  const change = message?.role === "agent" ? message.change : undefined;
  return change?.state === "waiting" ? change : null;
}

/** The conversation with what the team has answered to anything sent to them from it. */
export async function withAnswers(conversation: Conversation): Promise<Conversation> {
  const messages = await Promise.all(
    conversation.messages.map(async (message) => {
      if (message.role !== "agent" || message.change?.state !== "sent") return message;
      const decision = (await agentFindings().find(requestId(message.id)).catch(() => null))?.proposal?.decision;
      return { ...message, change: { ...message.change, answer: decision && decision !== "made" ? decision : null } };
    }),
  );
  return { ...conversation, messages };
}
