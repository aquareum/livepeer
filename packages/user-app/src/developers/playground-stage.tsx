"use client";

import { Button, cn, EASE_OUT_EXPO, FrameDots, RollingNumber, Segmented, StatusPill, useCopied } from "@livepeer/ui";
import { Check, Code, Copy, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { ShotDots } from "../chat/shot-dots";
import { Film } from "../media/film";
import type { Shape } from "../studio/mediums";
import type { PlaygroundModel } from "./playground-model";
import { wordsOf } from "./playground-words";
import { codeFor, type ApiCall, type CodeLanguage } from "./request-code";
import { LANGUAGES } from "./use-a-key";
import { isFinal, type Answer, type Stage as RunStage } from "./use-run";

/** How much of the width a frame of each shape takes, at the full height. The stage itself never changes size on a computer. */
const WIDTH: Record<Shape, string> = { "16:9": "100%", "1:1": "56.25%", "9:16": "31.64%" };
/** A phone has the height for them, and not the width. */
const TALLER: Record<Shape, string> = { "16:9": "", "1:1": "max-sm:aspect-square", "9:16": "max-sm:aspect-[3/4] max-sm:[--w:75%]" };

/** The words, on their way from the box they were written in to the frame, where they wait for what they ask for. */
function Words({ from, children }: { from: DOMRect | null; children: string }) {
  const words = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (!from || !words.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const here = words.current.getBoundingClientRect();
    words.current.animate([{ transform: `translate(${from.left - here.left}px, ${from.top - here.top}px)` }, { transform: "none" }], { duration: 720, easing: `cubic-bezier(${EASE_OUT_EXPO.join(",")})` });
  }, [from]);
  return <p ref={words} className="line-clamp-6 text-[20px] font-medium leading-7 tracking-[-0.014em] [overflow-wrap:anywhere]">{children}</p>;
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

function statusOf(model: PlaygroundModel, stage: RunStage | null, answer: Answer | null): { words: string; tone: "waiting" | "stopped" | "done" } | null {
  if (stage) return { tone: "waiting", words: model.makes === null ? "Waiting for the answer" : stage === "queued" ? "Waiting its turn" : model.makes === "video" ? "Making your video" : "Making your picture" };
  if (!answer) return null;
  if ("run" in answer) return answer.run.status >= 400 ? { tone: "stopped", words: `Refused with status ${answer.run.status}` } : { tone: "done", words: "Finished" };
  return { tone: "done", words: answer.first ? (model.makes === "video" ? "Your first video" : "Your first picture") : "Finished" };
}

export interface StageProps {
  model: PlaygroundModel;
  /** What is being asked for. Null while it can't be read. */
  request: Record<string, unknown> | null;
  stage: RunStage | null;
  answer: Answer | null;
  costing: boolean;
  amount: (credits: number) => string;
  /** Where the words were when Run was pressed. */
  from: DOMRect | null;
  jobs: ReactNode;
  /** The code that does the same. Null when the instance has no API to call. */
  code: { call: ApiCall | null; origin: string } | null;
}

/** The other half: an empty frame in the shape asked for, then the words in it, then what they became. */
export function Stage({ model, request, stage, answer, costing, amount, from, jobs, code }: StageProps) {
  const [coding, setCoding] = useState(false);
  const [dots, setDots] = useState<"here" | "gone">("here");
  const [language, setLanguage] = useState<CodeLanguage>("curl");
  // Pressing Run is asking to see what comes of it.
  const [ran, setRan] = useState(stage);
  if (ran !== stage) {
    setRan(stage);
    if (stage && !ran) {
      setCoding(false);
      setDots("here");
    }
  }
  const text = code?.call ? codeFor(language, code.call, { origin: code.origin }) : null;
  const { copied, copy } = useCopied(text ?? "");
  const made = answer && "generation" in answer ? answer.generation : null;
  const shape: Shape = made?.request.aspect ?? (model.makes && request ? wordsOf(request).shape : "16:9");
  const prompt = request ? wordsOf(request).prompt : "";
  const status = statusOf(model, stage, answer);
  return (
    <>
      <h2 className="sr-only">{coding ? "The code" : "What comes back"}</h2>
      <div className={cn("relative flex aspect-video w-full items-center justify-center [--w:100%]", TALLER[shape])}>
        {coding ? (
          <motion.div initial={{ opacity: 0, filter: "blur(4px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={{ duration: 0.3 }} className="absolute inset-0 flex flex-col overflow-hidden rounded-media border border-hairline bg-muted">
            {text ? (
              <>
                <Segmented label="Code language" size="sm" options={LANGUAGES} value={language} onValueChange={setLanguage} className="m-1.5 mb-0 self-start" />
                <pre tabIndex={0} aria-label="Code" className="min-h-0 flex-1 overflow-auto px-4 py-3 font-mono text-[12.5px] leading-5"><code className="font-[inherit]">{text}</code></pre>
              </>
            ) : <p className="m-auto px-6 text-center text-muted-foreground">Write the request as a JSON object to see the code for it.</p>}
          </motion.div>
        ) : answer && "run" in answer ? (
          <pre tabIndex={0} aria-label="What came back" className="absolute inset-0 overflow-auto rounded-media border border-hairline bg-muted px-4 py-3.5 font-mono text-[12.5px] leading-5"><code className="font-[inherit]">{JSON.stringify(answer.run.response, null, 2)}</code></pre>
        ) : (
          <motion.div initial={false} animate={{ width: WIDTH[shape] }} transition={{ duration: 0.52, ease: EASE_OUT_EXPO }} className="relative h-full max-sm:w-(--w)!">
            <div className="absolute inset-0 overflow-hidden rounded-media border border-hairline bg-muted">
              {made || stage ? null : <FrameDots lit={Math.min(1, prompt.length / 90)} strength={0.8} />}
              {made ? <Film key={made.id} footage={made} says={made.request.prompt} settled /> : null}
              {(stage || made) && dots !== "gone" ? <ShotDots state={made ? "arrived" : stage === "queued" ? "waiting" : "making"} travels={false} onRevealed={() => undefined} onDone={() => setDots("gone")} /> : null}
              {stage ? <div aria-hidden className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-muted from-40% to-transparent" /> : null}
              {!stage && !made ? <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-muted-foreground"><span data-clear>What comes back appears here.</span></p> : null}
            </div>
            {/* Not in the frame, which would cut them off on their way to it. */}
            <AnimatePresence>
              {stage && model.makes ? (
                <motion.div key="words" initial={false} exit={{ opacity: 0, filter: "blur(10px)", transition: { duration: 0.5 } }} className="pointer-events-none absolute inset-x-4 top-4 z-10">
                  <Words from={from}>{prompt}</Words>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </motion.div>
        )}
      </div>
      <div className="mt-3.5 flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2">
        {status ? <StatusPill tone={status.tone}>{status.words}</StatusPill> : null}
        {stage ? <p className="text-[13px] text-muted-foreground">You can leave. It will be in {jobs}.</p> : null}
        {answer ? <Cost answer={answer} costing={costing} amount={amount} /> : null}
        <span className="ml-auto flex gap-1.5">
          {coding && text ? <Button onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button> : null}
          {coding ? <Button size="icon" variant="ghost" aria-label="Close the code" onClick={() => setCoding(false)}><X /></Button> : code && !stage ? <Button onClick={() => setCoding(true)}><Code /><span className="sm:hidden">Code</span><span className="max-sm:hidden">Get the code</span></Button> : null}
        </span>
      </div>
    </>
  );
}
