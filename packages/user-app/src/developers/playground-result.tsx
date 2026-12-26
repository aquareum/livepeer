"use client";

import { Button, RollingNumber, Segmented, StatusPill, SurfacePart, Travels, useCopied } from "@livepeer/ui";
import { Check, Code, Copy, RotateCcw, X } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Film, Thumb, Waiting, Well } from "../media/film";
import { CodeBlock } from "./code-block";
import type { PlaygroundModel } from "./playground-model";
import { wordsOf } from "./playground-words";
import { codeFor, type ApiCall, type CodeLanguage } from "./request-code";
import { isFinal, type Answer } from "./use-run";
import { LANGUAGES } from "./use-a-key";

/** What was asked for, under what came of it. */
function Caption({ children }: { children: string }) {
  return <p className="line-clamp-3 text-[15px] font-medium leading-[22px] tracking-[-0.008em] [overflow-wrap:anywhere]">{children}</p>;
}

const captionOf = (model: PlaygroundModel, request: Record<string, unknown>): string => wordsOf(request).prompt || model.name;

/** The status is one thing from the first wait to the end, and only its words change. */
function Status({ children }: { children: ReactNode }) {
  return <Travels name="status">{children}</Travels>;
}

/** While it is being made. */
export function Making({ model, request, stage, jobs, another }: { model: PlaygroundModel; request: Record<string, unknown>; stage: "queued" | "running"; jobs: ReactNode; another: () => void }) {
  const words = model.makes === null ? "Waiting for the answer" : stage === "queued" ? "Waiting for a GPU" : model.makes === "video" ? "Making your video" : "Making your picture";
  return (
    <>
      <h2 tabIndex={-1} className="sr-only">Running</h2>
      <Waiting shape={model.makes ? wordsOf(request).shape : null} />
      <SurfacePart className="mt-3.5 px-0.5"><Caption>{captionOf(model, request)}</Caption></SurfacePart>
      <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-2 px-0.5">
        <Status><SurfacePart><StatusPill>{words}</StatusPill></SurfacePart></Status>
        <SurfacePart><p className="text-[13px] text-muted-foreground">You can leave. It will be in {jobs}.</p></SurfacePart>
        <SurfacePart className="w-full sm:ml-auto sm:w-auto"><Button className="w-full" onClick={another}><RotateCcw />Run another</Button></SurfacePart>
      </div>
    </>
  );
}

/** What it cost: about what was quoted until the engine has worked it out, and then exactly. */
function Cost({ answer, costing, amount }: { answer: Answer; costing: boolean; amount: (credits: number) => string }) {
  const { credits_charged: credits } = "run" in answer ? answer.run : answer.generation;
  const seconds = ("run" in answer ? answer.run.elapsed_ms : answer.ms) / 1000;
  const known = isFinal(answer);
  return (
    <p className="text-[13px] tabular-nums text-muted-foreground">
      {seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s{" · "}
      <span aria-live="polite">
        {!known && !costing ? "Cost not known yet" : !known && !credits ? "Working out the cost…" : <>{known ? null : "about "}<RollingNumber value={credits} format={amount} className="font-medium text-foreground" /></>}
      </span>
    </p>
  );
}

/** What came back. */
export function Done({ model, request, answer, costing, amount, another, code }: { model: PlaygroundModel; request: Record<string, unknown>; answer: Answer; costing: boolean; amount: (credits: number) => string; another: () => void; code: (() => void) | null }) {
  const refused = "run" in answer && answer.run.status >= 400 ? answer.run.status : null;
  const words = refused !== null ? `Refused with status ${refused}` : "generation" in answer && answer.first ? (model.makes === "video" ? "Your first video" : "Your first picture") : "Finished";
  return (
    <>
      <h2 tabIndex={-1} className="sr-only">What came back</h2>
      {"generation" in answer ? <Film footage={answer.generation} says={answer.generation.request.prompt} shape={wordsOf(request).shape} /> : <Well><SurfacePart><CodeBlock code={JSON.stringify(answer.run.response, null, 2)} className="rounded-none border-0 [&_pre]:max-h-[420px] [&_pre]:overflow-y-auto" /></SurfacePart></Well>}
      <Travels name="caption" className="mt-3.5 px-0.5"><Caption>{captionOf(model, request)}</Caption></Travels>
      <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-2.5 px-0.5">
        <Status><StatusPill tone={refused === null ? "done" : "stopped"}>{words}</StatusPill></Status>
        <SurfacePart><Cost answer={answer} costing={costing} amount={amount} /></SurfacePart>
        <SurfacePart className="flex w-full gap-1.5 sm:ml-auto sm:w-auto">
          <Button className="flex-1 sm:flex-none" onClick={another}><RotateCcw />Run another</Button>
          {code ? <Button variant="primary" className="flex-1 sm:flex-none" onClick={code}><Code />Get the code</Button> : null}
        </SurfacePart>
      </div>
    </>
  );
}

/** The code that does the same, beside what it made if it has been run. */
export function TheCode({ model, request, answer, call, origin, back }: { model: PlaygroundModel; request: Record<string, unknown>; answer: Answer | null; call: ApiCall; origin: string; back: () => void }) {
  const [language, setLanguage] = useState<CodeLanguage>("curl");
  const code = codeFor(language, call, { origin });
  const { copied, copy } = useCopied(code);
  return (
    <>
      <h2 tabIndex={-1} className="sr-only">The code</h2>
      <div className="flex items-center gap-3.5">
        {answer && "generation" in answer ? <Thumb footage={answer.generation} shape={wordsOf(request).shape} /> : null}
        <Travels name="caption" className="min-w-0 flex-1 px-0.5"><Caption>{captionOf(model, request)}</Caption></Travels>
        <SurfacePart className="self-start"><Button size="icon-sm" variant="ghost" aria-label="Close the code" onClick={back}><X /></Button></SurfacePart>
      </div>
      <SurfacePart className="mt-3.5">
        <Segmented label="Code language" size="sm" options={LANGUAGES} value={language} onValueChange={setLanguage} className="mb-3" />
        <pre tabIndex={0} aria-label="Code" className="overflow-x-auto rounded-[18px] border border-hairline bg-muted px-4 py-3.5 font-mono text-[12.5px] leading-5"><code className="font-[inherit]">{code}</code></pre>
      </SurfacePart>
      <SurfacePart><Button variant="primary" size="lg" className="mt-3.5 w-full" onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button></SurfacePart>
    </>
  );
}
