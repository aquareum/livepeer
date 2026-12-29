import type { Metadata } from "next";

import { Chat } from "@/components/chat";
import { agentModels, chatAvailability, conversation, instance, me, models, offerings } from "@/lib/api";
import { choices, deviceAccountOf, reading } from "@/lib/page";

/** Seconds the browser may open this page again from the copy it has (`components/page-copies.ts`). */
export const unstable_dynamicStaleTime = 300;

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await reading(conversation((await params).id)))?.title ?? "Chat" };
}

export default async function ChatPage({ params }: Props) {
  const { id } = await params;
  const [found, offered, agents, chat, named, who, { name, content }, { defaults, memory }] = await reading(
    Promise.all([conversation(id), offerings("chat"), agentModels(), chatAvailability(), models(), me(), instance(), choices()]),
  );
  return (
    <Chat id={id} conversation={found} offerings={offered} agentModels={agents} chatUnavailable={!chat.available} models={named} characters={content.characters} reportTo={name} deviceAccount={await deviceAccountOf(who)} defaults={defaults} memory={memory} />
  );
}
