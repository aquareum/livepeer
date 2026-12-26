"use client";

import { byModelGroup, makes } from "@livepeer/api-client/makes";
import { Button, cn, EASE_OUT_EXPO, MakesIcon, RollingNumber, Select, Textarea } from "@livepeer/ui";
import { motion } from "motion/react";
import { useMemo, type RefObject } from "react";

import type { Shape } from "../studio/mediums";
import type { PlaygroundModel } from "./playground-model";
import { nextLength, nextShape, wordsOf } from "./playground-words";

const SHAPES: Record<Shape, { width: number; height: number }> = { "16:9": { width: 17, height: 10 }, "9:16": { width: 10, height: 17 }, "1:1": { width: 13, height: 13 } };
const CHIP = "inline-flex h-9 select-none items-center gap-[7px] rounded-full border border-hairline bg-card px-3.5 text-[13px] font-medium outline-none transition-[background-color,transform] duration-200 ease-out-expo hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96]";

/** What to make, in a sentence, with its shape and length to press. */
function Sentence({ request, change, words }: Pick<AskProps, "change" | "words"> & { request: Record<string, unknown> }) {
  const { prompt, shape, seconds } = wordsOf(request);
  return (
    <div className="flex flex-1 flex-col px-4 pb-2.5 pt-4">
      <textarea
        ref={words}
        aria-label="What should it make?"
        placeholder="Describe what it should make"
        rows={3}
        value={prompt}
        onChange={(event) => change({ prompt: event.target.value })}
        className="block field-sizing-content max-h-[336px] min-h-[84px] w-full flex-1 resize-none bg-transparent text-[20px] font-medium leading-7 tracking-[-0.014em] outline-none placeholder:text-subtle-foreground"
      />
      <div className="mt-3 flex gap-1.5">
        <button type="button" className={CHIP} aria-label={`Shape ${shape}. Press to change.`} onClick={() => change({ aspect: nextShape(shape) })}>
          <motion.span aria-hidden initial={false} animate={SHAPES[shape]} transition={{ duration: 0.36, ease: EASE_OUT_EXPO }} className="block rounded-[3px] border-[1.75px] border-current" />
          <span className="tabular-nums">{shape}</span>
        </button>
        {seconds === null ? null : (
          <button type="button" className={CHIP} aria-label={`Length ${seconds} seconds. Press to change.`} onClick={() => change({ duration_seconds: nextLength(seconds) })}>
            <RollingNumber value={seconds} format={(value) => `${value}\u00a0s`} />
          </button>
        )}
      </div>
    </div>
  );
}

export interface AskProps {
  models: PlaygroundModel[];
  model: PlaygroundModel;
  choose: (app: string) => void;
  /** What is sent, as JSON, and the same read. Null when it can't be. */
  text: string;
  request: Record<string, unknown> | null;
  write: (text: string) => void;
  change: (fields: Record<string, unknown>) => void;
  /** Whether a picture or a video is asked for as JSON too. */
  asJson: boolean;
  setAsJson: (asJson: boolean) => void;
  /** The cost of this very request, for the button. `stale` while a changed request is being priced. */
  price: { credits: number; approximate: boolean; stale: boolean } | null;
  amount: (credits: number) => string;
  /** The price in words, where there is none for this very request. */
  priceNote: string | null;
  error: string | null;
  signInHref: string | null;
  running: boolean;
  run: () => void;
  /** Where the words are, for them to leave from. */
  words: RefObject<HTMLTextAreaElement | null>;
}

/** A model, what it should make, and what that costs on the button that does it. */
export function Ask({ models, model, choose, text, request, write, change, asJson, setAsJson, price, amount, priceNote, error, signInHref, running, run, words }: AskProps) {
  const groups = useMemo(
    () => byModelGroup(models, ({ app }) => app).map(({ group, items }) => ({ label: group, options: items.map(({ app, name }) => ({ value: app, label: name, keywords: app, icon: <MakesIcon makes={makes(app)} /> })) })),
    [models],
  );
  const inWords = model.makes !== null && !asJson && request !== null;
  const empty = inWords && !wordsOf(request).prompt.trim();
  return (
    <>
      <div className="flex items-center gap-1">
        <label htmlFor="playground-model" className="sr-only">Model</label>
        <Select id="playground-model" searchLabel="Find a model" groups={groups} value={model.app} onValueChange={choose} className="min-w-0 flex-1 border-transparent bg-transparent px-2 font-medium hover:border-transparent hover:bg-hover data-[state=open]:border-transparent" />
        {model.makes ? <Button size="sm" variant="ghost" disabled={request === null} onClick={() => setAsJson(!asJson)}>{asJson ? "Edit in words" : "Edit as JSON"}</Button> : null}
      </div>
      <div className="mt-2 flex flex-1 flex-col rounded-media border border-hairline bg-muted transition-colors duration-200 focus-within:border-input">
        {inWords ? <Sentence request={request} change={change} words={words} />
          : <Textarea aria-label="Request, as JSON" rows={8} value={text} onChange={(event) => write(event.target.value)} spellCheck={false} className="flex-1 rounded-none border-0 bg-transparent px-4 py-3.5 font-mono text-[12.5px] leading-5 focus-visible:ring-0" />}
      </div>
      {model.makes === null || priceNote ? <p className="mt-2.5 px-1 text-caption text-muted-foreground">{priceNote ? `${priceNote}. ` : ""}{model.makes ? null : "Sent as you write it. The network doesn’t say what each model takes, so this one may need other fields."}</p> : null}
      {error ? <p role="alert" className="mt-2.5 px-1 text-caption text-destructive">{error}</p> : null}
      {signInHref ? <Button asChild variant="primary" size="lg" className="mt-3.5 w-full"><a href={signInHref}>Sign in to run it</a></Button> : (
        <Button variant="primary" size="lg" className="mt-3.5 w-full" disabled={empty || running} onClick={run}>
          {running ? "Running…" : <>Run{" "}{price ? <span className={cn("font-normal transition-opacity duration-200", price.stale ? "opacity-40" : "opacity-70")}>{price.approximate ? "about " : ""}<RollingNumber value={price.credits} format={amount} /></span> : null}</>}
        </Button>
      )}
    </>
  );
}
