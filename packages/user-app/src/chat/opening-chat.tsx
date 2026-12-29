"use client";

import type { AgentMessage, AgentModel, Offering } from "@livepeer/api-client/types";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";

import { EASE_OUT_EXPO } from "@livepeer/ui";

import { Composer, messageFrom, type ComposerValue } from "../home/composer";
import { AgentTurn } from "./agent-turn";
import { ChatFrame, NEXT_MESSAGE, SentMessage } from "./chat-frame";

/** Moves what was said from the box it was written in to its place in the conversation. */
function useCarried(from: DOMRect | null) {
  const said = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const words = said.current?.querySelector("p");
    if (!from || !words || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = words.getBoundingClientRect();
    const easing = `cubic-bezier(${EASE_OUT_EXPO.join(",")})`;
    // Both hold their words 16px in. The box starts them 2px lower.
    const moves = [
      words.animate([{ transform: `translate(${from.left - to.left}px, ${from.top + 2 - to.top}px)` }, { transform: "none" }], { duration: 680, easing }),
      words.animate([{ backgroundColor: "transparent" }, { backgroundColor: getComputedStyle(words).backgroundColor }], { duration: 420, delay: 200, fill: "backwards" }),
    ];
    return () => moves.forEach((move) => move.cancel());
  }, [from]);
  return said;
}

const nothing = () => undefined;

/** The turn as the instance starts one, so nothing moves when its own takes this one's place. */
const firstStep = (app: string | null): AgentMessage => ({
  id: "opening",
  role: "agent",
  state: "working",
  steps: [{ id: "opening-plan", kind: "plan", title: "Read the request", detail: "Working out what this needs.", app, state: "running" }],
  text: null,
  generation_ids: [],
  analysis: null,
  elapsed_ms: 0,
  created_at: "",
});

/**
 * A conversation from the moment its first message is sent until its own page is there. It is that page as it will
 * open, so sending is seen at once and the wait is spent looking at the conversation. Its composer can't be used yet.
 */
export function OpeningChat({ sent, from = null, empty, offerings, agentModels, sources }: {
  sent: ComposerValue;
  /** Where its words were written. */
  from?: DOMRect | null;
  empty: ComposerValue;
  offerings: ReadonlyArray<Offering>;
  agentModels: ReadonlyArray<AgentModel>;
  /** What the composer can add from, which decides the buttons it shows. */
  sources: Pick<ComponentProps<typeof Composer>, "loadLibrary" | "loadCharacters" | "upload">;
}) {
  const [message] = useState(() => firstStep(sent.model));
  const { text } = messageFrom(sent);
  const said = useCarried(from);
  return (
    <ChatFrame
      foot={
        <div inert>
          <Composer value={{ ...empty, cast: sent.cast, model: sent.model }} onChange={nothing} onSubmit={nothing} offerings={offerings} agentModels={agentModels} placeholder={NEXT_MESSAGE} compact {...sources} />
        </div>
      }
    >
      <div ref={said}><SentMessage message={{ text, cast: sent.cast }} /></div>
      <AgentTurn message={message} generations={[]} models={agentModels.map(({ app, model, context_tokens }) => ({ app, model, context_tokens }))} onOpenInStudio={nothing} onOpenMoment={nothing} conversationId="" asked={text} />
    </ChatFrame>
  );
}
