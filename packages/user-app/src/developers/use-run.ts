"use client";

import type { CapabilityRun, Generation, RunCost } from "@livepeer/api-client/types";
import { startUnderway } from "@livepeer/ui";
import { useCallback, useEffect, useRef, useState } from "react";

import type { PlaygroundModel } from "./playground-model";

export type Medium = "image" | "video";

/** Waiting for its turn, or being made. */
export type Stage = "queued" | "running";

export interface RunActions {
  run: (app: string, request: Record<string, unknown>) => Promise<{ run: CapabilityRun } | { refused: string }>;
  /** What a run cost, once it was over: asked again until it is final. */
  getRunCost: (jobId: string) => Promise<RunCost | null>;
  /** Where something being made is followed, by its id. */
  generationsAt: string;
  make: (app: string, kind: Medium, request: Record<string, unknown>) => Promise<{ generation: Generation } | { refused: string }>;
}

/** What came back. `first` is for the first picture or video this person has ever made. */
export type Answer = { run: CapabilityRun } | { generation: Generation; ms: number; first: boolean };

const POLL_MS = 1500;
/** Once nobody is looking at it, a job is only followed for the mark beside Jobs. */
const POLL_AWAY_MS = 5000;
/** Something that never ends, because whatever was making it is gone, isn't followed for ever. */
const FOLLOWED_MS = 60 * 60_000;
/** The engine works out what jobs cost every half a minute, so one is asked about often enough to seem prompt, for two minutes. */
const COST_POLL_MS = 4000;
const COST_ASKS = 30;

/** How often in a row it may not be answered before it is given up on. A restart is a few of them. */
const MISSES = 8;

/**
 * How a picture or a video is getting on. An address and not a server action: an action belongs to the page it was
 * called from, and this goes on being asked from whichever page someone has moved on to.
 */
async function getGeneration(at: string, id: string): Promise<Generation | null> {
  const response = await fetch(`${at}/${encodeURIComponent(id)}`, { redirect: "error" });
  if (!response.ok) throw new Error(`How it is getting on couldn't be read (${response.status})`);
  return (await response.json()) as Generation | null;
}

export const isFinal = (answer: Answer): boolean => ("run" in answer ? answer.run : answer.generation).credits_final;

/** Runs a model and follows it until it is over and its cost is known. Something left behind is still followed, for the navigation. */
export function useRun({ run, getRunCost, generationsAt, make }: RunActions, madeBefore: ReadonlyArray<Medium>) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const made = useRef(new Set(madeBefore));
  // Leaving the page, or asking for something else, stops this page showing what it asked for before.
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
      const [generation, cost] = answer !== null && "run" in answer ? [null, await getRunCost(unsettled).catch(() => null)] : [await getGeneration(generationsAt, unsettled).catch(() => null), null];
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
  }, [unsettled, getRunCost]);

  const clear = useCallback(() => {
    asked.current += 1;
    setAnswer(null);
    setStage(null);
    setError(null);
  }, []);

  const start = async ({ app, makes }: PlaygroundModel, request: Record<string, unknown>) => {
    clear();
    const turn = asked.current;
    const current = () => asked.current === turn;
    const started = Date.now();
    const ended = startUnderway();
    const fail = (why: string) => {
      ended(false);
      if (!current()) return;
      setStage(null);
      setError(why);
    };
    const finish = (what: Answer, worked: boolean) => {
      ended(worked);
      if (!current()) return;
      setStage(null);
      setAnswer(what);
    };
    setStage(makes ? "queued" : "running");
    try {
      if (makes === null) {
        const outcome = await run(app, request);
        return "refused" in outcome ? fail(outcome.refused) : finish(outcome, outcome.run.status < 400);
      }
      const outcome = await make(app, makes, request);
      if ("refused" in outcome) return fail(outcome.refused);
      let { generation } = outcome;
      let misses = 0;
      while (generation.state === "queued" || generation.state === "running") {
        if (current()) setStage(generation.state);
        await new Promise((resolve) => setTimeout(resolve, current() ? POLL_MS : POLL_AWAY_MS));
        const now = await getGeneration(generationsAt, generation.id).catch(() => null);
        misses = now ? 0 : misses + 1;
        if (misses > MISSES || Date.now() - started > FOLLOWED_MS) throw new Error("It stopped being answered for.");
        generation = now ?? generation;
      }
      if (generation.state === "failed") return fail(generation.failure?.message ?? "It wasn't made.");
      const first = !made.current.has(makes);
      made.current.add(makes);
      finish({ generation, ms: Date.now() - started, first }, true);
    } catch {
      fail("No answer came back. If it started, it's in your jobs with what it cost.");
    }
  };

  return { answer, stage, error, setError, /** Whether the cost is still being asked about. */ costing: unsettled !== null && !gaveUp, start, clear };
}
