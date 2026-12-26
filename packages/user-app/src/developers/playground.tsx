"use client";

import { byModelGroup, makes } from "@livepeer/api-client/makes";
import type { CapabilityRun, Generation, Quote, RunCost } from "@livepeer/api-client/types";
import { Button, Card, EmptyState, MakesIcon, Segmented, Select, Textarea, VideoPlayer } from "@livepeer/ui";
import { Blocks, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { MockArtwork } from "../media/mock-artwork";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { CodeBlock } from "./code-block";
import { callFor, priceWords, type PlaygroundModel } from "./playground-model";
import { CallCode } from "./use-a-key";

export interface PlaygroundProps {
  models: PlaygroundModel[];
  /** The one to open on, by its app. The first when it isn't one that can be run here. */
  initial: string | null;
  origin: string;
  /** Whether the instance serves its REST API. Without it there is no code to copy. */
  api: boolean;
  run: (app: string, request: Record<string, unknown>) => Promise<{ run: CapabilityRun } | { refused: string }>;
  /** What a run cost, once it was over: asked again until it is final. */
  getRunCost: (jobId: string) => Promise<RunCost | null>;
  make: (app: string, kind: "image" | "video", request: Record<string, unknown>) => Promise<{ generation: Generation } | { refused: string }>;
  /** What a picture or a video would cost as it is asked for. Null when nobody is saying. */
  quote: (app: string, kind: "image" | "video", request: Record<string, unknown>) => Promise<Quote | null>;
  getGeneration: (id: string) => Promise<Generation | null>;
  /** Where the reader's jobs are listed. */
  jobs: { href: string; label: string };
  /** For a visitor, who signs in to run anything. */
  signInHref: string | null;
}

type Answer = { run: CapabilityRun } | { generation: Generation; ms: number };

const POLL_MS = 1500;
/** The engine works out what jobs cost every half a minute, so one is asked about often enough to seem prompt, for two minutes. */
const COST_POLL_MS = 4000;
const COST_ASKS = 30;
/** How long typing has to stop before the price of what was typed is asked for. */
const QUOTE_AFTER_MS = 400;
const asText = (request: Record<string, unknown>) => JSON.stringify(request, null, 2);

/** The request as written, or null when it isn't a JSON object. */
function parse(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Run any model that answers a single request, for real, and copy the code that does the same. The
 * network doesn't say what each one takes (engine request R1), so the request is JSON.
 */
export function Playground({ models, initial, origin, api, run, getRunCost, make, quote, getGeneration, jobs, signInHref }: PlaygroundProps) {
  const Link = useLink();
  const money = useMoney();
  const [model, setModel] = useState(() => models.find(({ app }) => app === initial) ?? models[0]);
  const groups = useMemo(
    () => byModelGroup(models, ({ app }) => app).map(({ group, items }) => ({ label: group, options: items.map(({ app, name }) => ({ value: app, label: name, keywords: app, icon: <MakesIcon makes={makes(app)} /> })) })),
    [models],
  );
  const [text, setText] = useState(() => (model ? asText(model.request) : ""));
  const [pane, setPane] = useState<"result" | "code">("result");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Leaving the page, or asking for something else, stops this page following what it asked for before.
  const asked = useRef(0);
  useEffect(() => () => void (asked.current += 1), []);

  // What it cost is settled after the answer is here. The result is shown at once, and its cost when it is known.
  const unsettled = answer === null || isFinal(answer) ? null : "run" in answer ? answer.run.job_id : answer.generation.id;
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    setGaveUp(false);
    if (unsettled === null) return;
    let asks = 0;
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const ask = async () => {
      const [generation, cost] = answer !== null && "run" in answer ? [null, await getRunCost(unsettled).catch(() => null)] : [await getGeneration(unsettled).catch(() => null), null];
      if (gone) return;
      if (generation?.credits_final) return setAnswer((held) => (held && "generation" in held ? { ...held, generation: { ...held.generation, credits_charged: generation.credits_charged, credits_final: true } } : held));
      if (cost?.credits_final) return setAnswer((held) => (held && "run" in held ? { run: { ...held.run, ...cost } } : held));
      if ((asks += 1) >= COST_ASKS) return setGaveUp(true);
      timer = setTimeout(() => void ask(), COST_POLL_MS);
    };
    timer = setTimeout(() => void ask(), COST_POLL_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
    // Only what is asked about matters: the answer itself changes once, when its cost arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsettled, getRunCost, getGeneration]);

  // A picture or a video costs by what is asked for, such as its length, so its price follows the request.
  const [quoted, setQuoted] = useState<{ for: string; quote: Quote | null } | null>(null);
  const asking = model ? `${model.app}\n${text}` : "";
  useEffect(() => {
    const request = parse(text);
    if (!model?.makes || !request) return;
    const { app, makes } = model;
    let stale = false;
    const timer = setTimeout(() => {
      quote(app, makes, request).catch(() => null).then((answer) => !stale && setQuoted({ for: asking, quote: answer }));
    }, QUOTE_AFTER_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [model, text, asking, quote]);

  if (!model) return <EmptyState icon={Blocks} title="Nothing to run right now" body="No model that answers a single request is being offered. Try again later." />;
  const request = parse(text);

  const answered = quoted?.for === asking ? quoted.quote : null;
  const price = model.makes === null || (quoted?.for === asking && !answered) ? priceWords(model.price, money) : answered ? `${answered.approximate ? "About " : ""}${money.amount(answered.credits)} a run` : null;

  const choose = (app: string) => {
    const next = models.find((entry) => entry.app === app);
    if (!next) return;
    asked.current += 1;
    // What was asked for is carried over where both take a prompt.
    const prompt = request?.prompt;
    setModel(next);
    setText(asText("prompt" in next.request && typeof prompt === "string" ? { ...next.request, prompt } : next.request));
    setAnswer(null);
    setError(null);
    setRunning(false);
  };

  const submit = async () => {
    if (!request) return setError("The request has to be a JSON object.");
    const turn = (asked.current += 1);
    const current = () => asked.current === turn;
    const started = Date.now();
    setPane("result");
    setAnswer(null);
    setError(null);
    setRunning(true);
    try {
      if (model.makes === null) {
        const outcome = await run(model.app, request);
        if (!current()) return;
        if ("refused" in outcome) setError(outcome.refused);
        else setAnswer(outcome);
      } else {
        const outcome = await make(model.app, model.makes, request);
        if (!current()) return;
        if ("refused" in outcome) return setError(outcome.refused);
        let { generation } = outcome;
        while (generation.state === "queued" || generation.state === "running") {
          await new Promise((resolve) => setTimeout(resolve, POLL_MS));
          if (!current()) return;
          generation = (await getGeneration(generation.id)) ?? generation;
          if (!current()) return;
        }
        if (generation.state === "failed") setError(generation.failure?.message ?? "It wasn't made.");
        else setAnswer({ generation, ms: Date.now() - started });
      }
    } catch {
      if (current()) setError("No answer came back. If it started, it's in your jobs with what it cost.");
    } finally {
      if (current()) setRunning(false);
    }
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card className="flex min-w-0 flex-col gap-4 p-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="playground-model" className="text-caption font-medium">Model</label>
          <Select id="playground-model" searchLabel="Find a model" groups={groups} value={model.app} onValueChange={choose} />
          <p className="truncate font-mono text-[11px] text-subtle-foreground">{model.app}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="playground-request" className="text-caption font-medium">Request</label>
          <Textarea id="playground-request" rows={9} value={text} onChange={(event) => setText(event.target.value)} spellCheck={false} className="font-mono text-[12.5px] leading-5" />
          {model.makes ? null : <p className="text-caption text-subtle-foreground">Sent as you write it. The network doesn’t say what each model takes, so this one may need other fields.</p>}
        </div>
        {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {signInHref ? <Button asChild variant="primary"><a href={signInHref}>Sign in to run it</a></Button> : <Button variant="primary" disabled={running} onClick={() => void submit()}><Play />{running ? "Running…" : "Run"}</Button>}
          <p className="text-caption text-muted-foreground">{price === null ? "Checking the price…" : `${price}${(answered ?? model.price) && !signInHref && money.ownerPays ? ", from your budget" : ""}`}</p>
        </div>
      </Card>

      <div className="min-w-0">
        {api ? <Segmented label="Show" size="sm" options={[{ value: "result", label: "Result" }, { value: "code", label: "Code" }]} value={pane} onValueChange={setPane} className="mb-3" /> : null}
        {api && pane === "code" ? (
          request ? <CallCode call={callFor(model, request)} origin={origin} /> : <p className="text-body text-muted-foreground">Write the request as a JSON object to see the code for it.</p>
        ) : answer ? (
          <Result answer={answer} waiting={unsettled !== null && !gaveUp} cost={money.amount} jobs={<Link href={jobs.href} className="text-foreground underline underline-offset-2">{jobs.label}</Link>} />
        ) : (
          <div role="status" className={`flex min-h-[240px] items-center justify-center rounded-media border border-hairline bg-muted px-6 text-center text-body text-muted-foreground ${running ? "animate-pulse" : ""}`}>{running ? (model.makes === "video" ? "Making it. A video can take a few minutes." : "Waiting for the answer…") : "What comes back appears here."}</div>
        )}
      </div>
    </div>
  );
}

const isFinal = (answer: Answer): boolean => ("run" in answer ? answer.run : answer.generation).credits_final;

function Result({ answer, waiting, cost, jobs }: { answer: Answer; /** Whether the cost is still being asked about. */ waiting: boolean; cost: (credits: number) => string; jobs: React.ReactNode }) {
  const { credits_charged: credits } = "run" in answer ? answer.run : answer.generation;
  const ms = "run" in answer ? answer.run.elapsed_ms : answer.ms;
  return (
    <>
      {"run" in answer ? <CodeBlock code={JSON.stringify(answer.run.response, null, 2)} /> : <Made generation={answer.generation} />}
      <p className="mt-3 flex flex-wrap items-center justify-between gap-x-4 text-caption text-muted-foreground">
        <span>{"run" in answer && answer.run.status >= 400 ? `Refused with status ${answer.run.status} · ` : ""}{(ms / 1000).toFixed(1)} s · <span aria-live="polite">{isFinal(answer) ? cost(credits) : waiting ? "Working out the cost…" : "Cost not known yet"}</span></span>
        {jobs}
      </p>
    </>
  );
}

function Made({ generation: { image, video, artwork, request } }: { generation: Generation }) {
  const shape = request.aspect === "9:16" ? "mx-auto aspect-[9/16] max-h-[520px]" : request.aspect === "1:1" ? "aspect-square max-h-[520px]" : "aspect-video";
  if (video) return <VideoPlayer src={video} className={`${shape} w-full overflow-hidden rounded-media`} />;
  // eslint-disable-next-line @next/next/no-img-element -- the instance's own file, at the size it was made
  if (image) return <img src={image} alt={request.prompt} className="max-h-[520px] w-full rounded-media object-contain" />;
  return <div className={`relative overflow-hidden rounded-media ${shape}`}><MockArtwork artwork={artwork} className="absolute inset-0 size-full" /></div>;
}
