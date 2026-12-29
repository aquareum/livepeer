"use client";

import { Button } from "@livepeer/ui";
import { MessageCircle } from "lucide-react";
import { useEffect } from "react";

import { useChat } from "./chat-state";

/** From this width there is room for the chat beside a page. Below it the chat opens as a page of its own. */
export const BESIDE = "(min-width: 1100px)";

/** Opens the chat beside the page it is on, with a few things to ask about that page. Not there for someone who has no chat. */
export function AskButton({ ideas }: { ideas: ReadonlyArray<string> }) {
  const chat = useChat();
  const setIdeas = chat?.setIdeas;
  const listed = ideas.join("\n");
  useEffect(() => {
    setIdeas?.(listed.split("\n"));
    return () => setIdeas?.([]);
  }, [setIdeas, listed]);
  if (!chat || chat.beside) return null;
  return (
    <Button size="sm" onClick={() => (window.matchMedia(BESIDE).matches ? chat.setBeside(true) : chat.go(chat.href))}>
      <MessageCircle aria-hidden className="size-4" strokeWidth={1.75} />
      Ask
    </Button>
  );
}
