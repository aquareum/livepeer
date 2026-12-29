import { ChatView } from "@livepeer/console";
import type { Metadata } from "next";

import { operatorApi } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ chat?: string | string[] }> }) {
  await operatorApi();
  const { chat } = await searchParams;
  return <ChatView id={typeof chat === "string" ? chat : null} />;
}
