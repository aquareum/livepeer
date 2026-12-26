"use client";

import { byModelGroup, makes } from "@livepeer/api-client/makes";
import { Button, cn, EASE_OUT_EXPO, MakesIcon, RollingNumber, Select, SurfacePart, Textarea } from "@livepeer/ui";
import { motion } from "motion/react";
import { useMemo } from "react";

import { Well } from "../media/film";
import type { Shape } from "../studio/mediums";
import type { PlaygroundModel } from "./playground-model";
import { nextLength, nextShape, wordsOf } from "./playground-words";

const SHAPES: Record<Shape, { width: number; height: number }> = { "16:9": { width: 17, height: 10 }, "9:16": { width: 10, height: 17 }, "1:1": { width: 13, height: 13 } };
const CHIP = "inline-flex h-9 select-none items-center gap-[7px] rounded-full border border-hairline bg-card px-3.5 text-[13px] font-medium outline-none transition-[background-color,transform] duration-200 ease-out-expo hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96]";

/** What to make, in a sentence, with its shape and length to press. */
function Sentence({ request, change }: { request: Record<string, unknown>; change: (fields: Record<string, unknown>) => void }) {
  const { prompt, shape, seconds } = wordsOf(request);
  return (
    <div className="px-4 pb-2.5 pt-4">
      <textarea
        aria-label="What should it make?"
        placeholder="Describe what it should make"
        rows={3}
        value={prompt}
        onChange={(event) => change({ prompt: event.target.value })}
        className="block field-sizing-content max-h-[336px] min-h-[84px] w-full resize-none bg-transparent text-[20px] font-medium leading-7 tracking-[-0.014em] outline-none placeholder:text-subtle-foreground"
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
  run: () => void;
  /** Goes to the code. Null when the instance has no API to call. */
  code: (() => void) | null;
}

/** The first step: a model, what it should make, and what that costs on the button that does it. */
export function Ask({ models, model, choose, text, request, write, change, asJson, setAsJson, price, amount, priceNote, error, signInHref, run, code }: AskProps) {
  const groups = useMemo(
    () => byModelGroup(models, ({ app }) => app).map(({ group, items }) => ({ label: group, options: items.map(({ app, name }) => ({ value: app, label: name, keywords: app, icon: <MakesIcon makes={makes(app)} /> })) })),
    [models],
  );
  const inWords = model.makes !== null && !asJson && request !== null;
  const empty = inWords && !wordsOf(request).prompt.trim();
  return (
    <>
      <h2 tabIndex={-1} className="sr-only">What to run</h2>
      <SurfacePart className="mb-2">
        <label htmlFor="playground-model" className="sr-only">Model</label>
        <Select id="playground-model" searchLabel="Find a model" groups={groups} value={model.app} onValueChange={choose} className="border-transparent bg-transparent px-2 font-medium hover:border-transparent hover:bg-hover data-[state=open]:border-transparent" />
      </SurfacePart>
      <Well className="transition-colors duration-200 focus-within:border-input">
        <SurfacePart>
          {inWords ? <Sentence request={request} change={change} />
            : <Textarea aria-label="Request, as JSON" rows={8} value={text} onChange={(event) => write(event.target.value)} spellCheck={false} className="rounded-none border-0 bg-transparent px-4 py-3.5 font-mono text-[12.5px] leading-5 focus-visible:ring-0" />}
        </SurfacePart>
      </Well>
      {model.makes ? null : <SurfacePart><p className="mt-2.5 px-1 text-caption text-muted-foreground">{priceNote ? `${priceNote}. ` : ""}Sent as you write it. The network doesn’t say what each model takes, so this one may need other fields.</p></SurfacePart>}
      {model.makes && priceNote ? <p className="mt-2.5 px-1 text-caption text-muted-foreground">{priceNote}</p> : null}
      {error ? <p role="alert" className="mt-2.5 px-1 text-caption text-destructive">{error}</p> : null}
      <SurfacePart className="mt-3.5">
        {signInHref ? <Button asChild variant="primary" size="lg" className="w-full"><a href={signInHref}>Sign in to run it</a></Button> : (
          <Button variant="primary" size="lg" className="w-full" disabled={empty} onClick={run}>
            Run{" "}
            {price ? <span className={cn("font-normal transition-opacity duration-200", price.stale ? "opacity-40" : "opacity-70")}>{price.approximate ? "about " : ""}<RollingNumber value={price.credits} format={amount} /></span> : null}
          </Button>
        )}
      </SurfacePart>
      {code || model.makes ? (
        <SurfacePart className="-mb-1 mt-1.5 flex justify-center gap-1">
          {code ? <Button size="sm" variant="ghost" onClick={code}>Get the code</Button> : null}
          {model.makes ? <Button size="sm" variant="ghost" disabled={request === null} onClick={() => setAsJson(!asJson)}>{asJson ? "Edit in words" : "Edit as JSON"}</Button> : null}
        </SurfacePart>
      ) : null}
    </>
  );
}
