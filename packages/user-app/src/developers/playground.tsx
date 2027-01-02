"use client";

import type { Quote } from "@livepeer/api-client/types";
import { Card, EmptyState } from "@livepeer/ui";
import { Blocks } from "lucide-react";
import { AnimatePresence, MotionConfig } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { Glow } from "../media/film";
import { useLink } from "../shell/link";
import { AccountMoneyProvider, useMoney } from "../shell/money";
import { Ask } from "./playground-ask";
import { callFor, priceWords, type PlaygroundModel } from "./playground-model";
import { Stage } from "./playground-stage";
import { parseRequest } from "./playground-words";
import { useRun, type Medium, type RunActions } from "./use-run";

export interface PlaygroundProps extends RunActions {
  models: PlaygroundModel[];
  /** The one to open on, by its app. The first when it isn't one that can be run here. */
  initial: string | null;
  /** What this person has made before. The first of each is marked. */
  madeBefore: ReadonlyArray<Medium>;
  origin: string;
  /** Whether the instance serves its REST API. Without it there is no code to copy. */
  api: boolean;
  /** What a picture or a video would cost as it is asked for. Null when nobody is saying. */
  quote: (app: string, kind: Medium, request: Record<string, unknown>) => Promise<Quote | null>;
  /** Where the reader's jobs are listed, and what that page is called. */
  jobs: { href: string; label: string };
  /** For a visitor, who signs in to run anything. */
  signInHref: string | null;
}

/** How long typing has to stop before the price of what was typed is asked for. */
const QUOTE_AFTER_MS = 400;
const asText = (request: Record<string, unknown>) => JSON.stringify(request, null, 2);

/**
 * Run any model that answers a single request, for real, and copy the code that does the same. A picture or a video is
 * asked for in a sentence. The network doesn't say what the others take (engine request R1), so theirs is JSON. What is
 * sent is the JSON either way. Two even halves: what is asked for, and the frame its words go to and become.
 */
export function Playground(props: PlaygroundProps) {
  return <AccountMoneyProvider><Sides {...props} /></AccountMoneyProvider>;
}

function Sides({ models, initial, madeBefore, origin, api, quote, jobs, signInHref, ...actions }: PlaygroundProps) {
  const Link = useLink();
  const money = useMoney();
  const [model, setModel] = useState(() => models.find(({ app }) => app === initial) ?? models[0]);
  const [text, setText] = useState(() => (model ? asText(model.request) : ""));
  const [asJson, setAsJson] = useState(false);
  const { answer, stage, error, setError, costing, start, clear } = useRun(actions, madeBefore);
  const words = useRef<HTMLTextAreaElement>(null);
  const half = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState<DOMRect | null>(null);
  // While it is being made the same thing can't be asked for twice by accident. Something else can, and takes its place here.
  const [sent, setSent] = useState<{ for: string; request: Record<string, unknown> } | null>(null);

  // A picture or a video costs by what is asked for, such as its length, so its price follows the request.
  const [quoted, setQuoted] = useState<{ for: string; app: string; quote: Quote | null } | null>(null);
  const asking = model ? `${model.app}\n${text}` : "";
  useEffect(() => {
    const request = parseRequest(text);
    if (!model?.makes || !request) return;
    const { app, makes } = model;
    let stale = false;
    const timer = setTimeout(() => {
      quote(app, makes, request).catch(() => null).then((answer) => !stale && setQuoted({ for: asking, app, quote: answer }));
    }, QUOTE_AFTER_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [model, text, asking, quote]);

  if (!model) return <EmptyState icon={Blocks} title="Nothing to run right now" body="No model that answers a single request is being offered. Try again later." />;
  const request = parseRequest(text);
  const held = quoted?.app === model.app ? quoted : null;
  const priced = held?.quote ?? null;

  const write = (next: string) => {
    setText(next);
    setError(null);
  };

  const choose = (app: string) => {
    const next = models.find((entry) => entry.app === app);
    if (!next) return;
    // What was asked for is carried over where both take a prompt.
    const prompt = request?.prompt;
    setModel(next);
    setText(asText("prompt" in next.request && typeof prompt === "string" ? { ...next.request, prompt } : next.request));
    clear();
  };

  const run = () => {
    if (!request) return setError("The request has to be a JSON object.");
    setFrom(words.current?.getBoundingClientRect() ?? null);
    setSent({ for: asking, request });
    void start(model, request);
    // On a phone the other half is further down.
    half.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative isolate grid gap-4 text-[14px] leading-5 lg:grid-cols-2">
        <Card className="flex min-w-0 flex-col p-3.5 sm:p-[18px]">
          <Ask
            models={models}
            model={model}
            choose={choose}
            text={text}
            request={request}
            write={write}
            change={(fields) => write(asText({ ...request, ...fields }))}
            asJson={asJson}
            setAsJson={setAsJson}
            price={priced ? { credits: priced.credits, approximate: priced.approximate, stale: held?.for !== asking } : null}
            amount={money.amount}
            priceNote={model.makes === null || (held && !priced) ? priceWords(model.price, money) : null}
            error={error}
            signInHref={signInHref}
            running={stage !== null && sent?.for === asking}
            run={run}
            words={words}
          />
        </Card>
        <div ref={half} className="relative min-w-0 scroll-my-4 md:scroll-mt-[calc(var(--page-bar)+16px)]">
          <AnimatePresence>{answer && "generation" in answer ? <Glow key={answer.generation.id} footage={answer.generation} first={answer.first} /> : null}</AnimatePresence>
          <Card className="relative flex h-full flex-col p-3.5 sm:p-[18px]">
            <Stage
              model={model}
              request={stage && sent ? sent.request : request}
              stage={stage}
              answer={answer}
              costing={costing}
              amount={money.amount}
              from={from}
              jobs={<Link href={jobs.href} className="text-foreground underline underline-offset-2">{jobs.label}</Link>}
              code={api ? { call: request ? callFor(model, request) : null, origin } : null}
            />
          </Card>
        </div>
      </div>
    </MotionConfig>
  );
}
