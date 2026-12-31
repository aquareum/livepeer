"use client";

import type { AgentMessage, AgentModel, Offering } from "@livepeer/api-client/types";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";

import { EASE_OUT_EXPO } from "@livepeer/ui";

import { Composer, messageFrom, type ComposerValue } from "../home/composer";
import { StageFloor, floorIsHere } from "../home/stage-floor";
import { AgentTurn } from "./agent-turn";
import { ChatFrame, NEXT_MESSAGE, SentMessage } from "./chat-frame";

/** Where the words were written and the creature stood when they were sent. */
export interface OpenedFrom {
  words: DOMRect;
  creature: DOMRect | null;
}

/** Moves what was said from the box it was written in to its place in the conversation, and the creature after it. */
function useCarried(from: OpenedFrom | null) {
  const chat = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const words = chat.current?.querySelector("[data-said] p");
    if (!from || !words || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = words.getBoundingClientRect();
    const easing = `cubic-bezier(${EASE_OUT_EXPO.join(",")})`;
    // The box holds its words 10px in and 8 down, what was said 16 and 10.
    const moves = [
      words.animate([{ transform: `translate(${from.words.left - to.left - 6}px, ${from.words.top - to.top - 2}px)` }, { transform: "none" }], { duration: 680, easing }),
      words.animate([{ backgroundColor: "transparent" }, { backgroundColor: getComputedStyle(words).backgroundColor }], { duration: 420, delay: 200, fill: "backwards" }),
    ];
    const creature = chat.current?.querySelector("[data-creature]");
    if (creature && from.creature) {
      const there = creature.getBoundingClientRect();
      const [x, y, size] = [from.creature.left - there.left, from.creature.top - there.top, from.creature.width / there.width];
      // It hops there: along an arc, and down to the size it has in a conversation.
      const hop = [0, 0.25, 0.5, 0.75, 1].map((at) => ({ transformOrigin: "0 0", transform: `translate(${x * (1 - at)}px, ${y * (1 - at) - Math.sin(Math.PI * at) * 36}px) scale(${size + (1 - size) * at})` }));
      moves.push(creature.animate(hop, { duration: 620, delay: 70, easing: "cubic-bezier(0.4, 0, 0.3, 1)", fill: "backwards" }));
      // What it is doing is said once it has passed.
      const says = creature.nextElementSibling;
      if (says) moves.push(says.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, delay: 450, fill: "backwards" }));
    }
    return () => moves.forEach((move) => move.cancel());
  }, [from]);
  return chat;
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
  from?: OpenedFrom | null;
  empty: ComposerValue;
  offerings: ReadonlyArray<Offering>;
  agentModels: ReadonlyArray<AgentModel>;
  /** What the composer can add from, which decides the buttons it shows. */
  sources: Pick<ComponentProps<typeof Composer>, "loadLibrary" | "loadCharacters" | "upload">;
}) {
  const [message] = useState(() => firstStep(sent.model));
  const { text } = messageFrom(sent);
  const chat = useCarried(from);
  const [floor] = useState(floorIsHere);
  return (
    <div ref={chat} className="flex min-h-0 flex-1 flex-col">
    <ChatFrame
      behind={floor ? <StageFloor held /> : null}
      foot={
        <div inert>
          <Composer value={{ ...empty, cast: sent.cast, model: sent.model }} onChange={nothing} onSubmit={nothing} offerings={offerings} agentModels={agentModels} placeholder={NEXT_MESSAGE} compact {...sources} />
        </div>
      }
    >
      <div data-said><SentMessage message={{ text, cast: sent.cast, attachments: sent.attachments }} /></div>
      <AgentTurn newest message={message} generations={[]} models={agentModels.map(({ app, model, context_tokens }) => ({ app, model, context_tokens }))} onOpenInStudio={nothing} onOpenMoment={nothing} conversationId="" asked={text} />
    </ChatFrame>
    </div>
  );
}
