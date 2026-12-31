"use client";

import type { Quote } from "@livepeer/api-client/types";
import { Button, Chip, SurfacePart } from "@livepeer/ui";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useCredits } from "../shell/credits";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { CHANGES } from "./changes";
import { shortfallWords } from "./mediums";
import { Price } from "./price";

export interface ChangeBoxProps {
  /** What a change would cost. */
  quote: () => Promise<Quote | { refused: string } | null>;
  /** Asks for it. Answers when it has started, or when it was refused. */
  onMake: (words: string) => Promise<void>;
  onBack: () => void;
}

const GROWN_MS = 540;

/** What should be different about a finished shot, in words, under the shot itself. */
export function ChangeBox({ quote, onMake, onBack }: ChangeBoxProps) {
  const Link = useLink();
  const { credits } = useCredits();
  const money = useMoney();
  const [words, setWords] = useState("");
  const [starting, setStarting] = useState(false);
  const [quoted, setQuoted] = useState<Quote | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const all = useRef<HTMLDivElement>(null);
  const ask = useRef(quote);
  useEffect(() => {
    let gone = false;
    void ask.current().then((answer) => {
      if (gone) return;
      if (answer && "refused" in answer) setRefused(answer.refused);
      else setQuoted(answer);
    });
    box.current?.focus({ preventScroll: true });
    // Once the surface has grown to fit it, so that the button is on the screen too.
    const timer = setTimeout(() => all.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), GROWN_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);
  const short = quoted !== null && (!quoted.affordable || quoted.credits > credits);
  const make = async () => {
    setStarting(true);
    try {
      await onMake(words);
    } finally {
      setStarting(false);
    }
  };

  return (
    <div ref={all} className="scroll-mb-28 md:scroll-mb-6" onKeyDown={(event) => event.key === "Escape" && onBack()}>
      <SurfacePart className="mt-3 flex items-center justify-between pl-0.5">
        <h3 id="change-words" className="text-[15px] font-medium tracking-[-0.008em]">What should change?</h3>
        <Button size="icon-sm" variant="ghost" onClick={onBack} aria-label="Leave it as it is" title="Leave it as it is"><X /></Button>
      </SurfacePart>
      <SurfacePart className="mt-1.5 rounded-[18px] border border-hairline bg-muted px-3.5 pb-2.5 pt-3 transition-colors duration-200 focus-within:border-input">
        <textarea
          ref={box}
          value={words}
          rows={2}
          maxLength={1500}
          onChange={(event) => setWords(event.target.value)}
          aria-labelledby="change-words"
          placeholder="Later in the day, colder, closer…"
          className="block field-sizing-content max-h-40 min-h-12 w-full resize-none bg-transparent text-[16px] leading-6 text-foreground outline-none placeholder:text-subtle-foreground"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {CHANGES.map((change) => (
            <Chip key={change} className="h-9 border border-hairline bg-card px-3.5 text-[13px] text-foreground" onClick={() => { setWords(change); box.current?.focus({ preventScroll: true }); }}>{change.split(",", 1)[0]}</Chip>
          ))}
        </div>
      </SurfacePart>
      <SurfacePart className="mt-3">
        <Button variant="primary" size="lg" className="w-full" disabled={!words.trim() || starting || short || refused !== null} onClick={() => void make()} aria-describedby={refused ? "change-refused" : short ? "change-short" : undefined}>
          {starting ? "Starting…" : "Make the change"}
          {quoted ? <Price credits={quoted.credits} approximate={quoted.approximate} /> : null}
        </Button>
      </SurfacePart>
      {refused ? <p id="change-refused" role="status" className="mt-2.5 px-1 text-caption text-muted-foreground">{refused}</p> : null}
      {short && quoted ? (
        <p id="change-short" role="status" className="mt-2.5 px-1 text-caption text-muted-foreground">
          {shortfallWords(credits, quoted.credits, money)}{" "}
          <Link href="/studio/settings/plan" className="font-medium text-foreground underline underline-offset-2">{money.ownerPays ? "Budget" : "Plan and credits"}</Link>
        </p>
      ) : null}
    </div>
  );
}
