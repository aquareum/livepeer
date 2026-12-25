"use client";

import type { AppModel, Generation, GenerationRequest, Offering, Quote } from "@livepeer/api-client/types";
import { Button, RollingNumber, cn } from "@livepeer/ui";
import { Coins, Info } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ResultReporting } from "../reporting/result-report";
import { useCredits } from "../shell/credits";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { DraftCard, type Draft } from "./draft-card";
import { GenerationTile } from "./generation-tile";
import type { SlotSources } from "./media-slot";
import { MEDIUMS, MEDIUM_ORDER, inputsFrom, missingInputs, offeringsFor, requestWithInputs, shortfallWords, slotsFor, startingFrame, studioModes, type Medium, type MediumSpec, type ModeSpec, type StudioDefaults } from "./mediums";
import { StudioHeader, type StudioTab } from "./studio-header";

export interface StudioScreenProps {
  medium: Medium;
  onTabChange: (tab: StudioTab) => void;
  /** What the instance offers in Create. */
  offerings: ReadonlyArray<Offering>;
  /** Modes the instance has taken out of the studio (`withdrawnModes`). */
  withdrawn?: ReadonlyArray<string>;
  /** The models behind the capabilities, from their runners. */
  models: ReadonlyArray<AppModel>;
  initialPrompt?: string;
  /** The shape and length a new video starts at: the person's own, when they have any. */
  defaults?: StudioDefaults | null;
  /** What one result of this draft would cost, in credits. */
  quote: (request: GenerationRequest) => Promise<Quote | null>;
  /** Starts one. A refusal comes back as the words to show: not enough credits, too many in flight. */
  createGeneration: (request: GenerationRequest) => Promise<{ generation: Generation } | { refused: string }>;
  getGeneration: (id: string) => Promise<Generation | null>;
  /** Cancels one that is still waiting. Null when it is gone. */
  cancelGeneration: (id: string) => Promise<{ generation: Generation } | { refused: string } | null>;
  /** What the account already has waiting or being made, read once when the studio opens. */
  listOpenGenerations?: () => Promise<Generation[]>;
  /** How a signed-in person adds an input: from their library, or a file from this device. */
  inputs?: SlotSources;
  /** Set for a guest: the composer works, and Generate waits for them to sign in here. */
  signInHref?: string;
  /** How a finished result is reported. Absent for a guest. */
  reporting?: ResultReporting;
  /** Whether the instance has characters, which are made on a page of their own. */
  characters?: boolean;
}

const POLL_MS = 700;

function requestFor(medium: Medium, spec: MediumSpec, mode: ModeSpec, offerings: ReadonlyArray<Offering>, prompt: string, defaults: StudioDefaults | null): GenerationRequest {
  const frame = startingFrame(medium, spec, mode, defaults);
  return {
    kind: medium,
    app: offeringsFor(mode, offerings)[0]?.app ?? mode.fallbackApp,
    prompt,
    aspect: frame.aspect,
    duration_seconds: frame.durationSeconds,
    resolution: spec.resolutions?.[0] ?? null,
  };
}

export function StudioScreen({ medium, onTabChange, offerings, withdrawn = [], models, initialPrompt = "", quote, createGeneration, getGeneration, cancelGeneration, listOpenGenerations, inputs: sources, signInHref, defaults = null, reporting, characters = false }: StudioScreenProps) {
  const Link = useLink();
  const guest = signInHref !== undefined;
  const spec = MEDIUMS[medium];
  const { credits, charge, add } = useCredits();
  const money = useMoney();
  const modes = studioModes(medium, withdrawn);
  const firstMode = modes[0] as ModeSpec;
  const [draft, setDraft] = useState<Draft>(() => ({
    mode: firstMode.value,
    variants: 1,
    request: requestFor(medium, spec, firstMode, offerings, initialPrompt, defaults),
    inputs: [],
  }));
  const [sending, setSending] = useState(0);
  const [generations, setGenerations] = useState<Generation[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const getRef = useRef(getGeneration);
  getRef.current = getGeneration;

  const mode = modes.find((entry) => entry.value === draft.mode) ?? firstMode;
  const available = offeringsFor(mode, offerings).length > 0;
  const slots = slotsFor(mode, offerings);
  const missing = missingInputs(slots, draft.inputs);
  // Asked of the instance, and again when what the price depends on changes. Null until it answers.
  const [quoted, setQuoted] = useState<Quote | null>(null);
  const quoteRef = useRef(quote);
  quoteRef.current = quote;
  const { kind: pricedKind, app: pricedApp, duration_seconds: pricedSeconds, resolution: pricedResolution } = draft.request;
  const priced = useRef(draft.request);
  priced.current = draft.request;
  useEffect(() => {
    let gone = false;
    void quoteRef.current(priced.current).then((answer) => {
      if (!gone) setQuoted(answer);
    });
    return () => {
      gone = true;
    };
  }, [pricedKind, pricedApp, pricedSeconds, pricedResolution]);
  const cost = quoted === null ? null : quoted.credits * draft.variants;
  const ready = available && draft.request.prompt.trim().length > 0 && !submitting && sending === 0 && missing.length === 0;
  const short = !guest && quoted !== null && (!quoted.affordable || (cost ?? 0) > credits);
  const pending = generations.some((entry) => entry.state === "queued" || entry.state === "running");

  const changeMode = useCallback(
    (value: string) => {
      const nextMode = modes.find((entry) => entry.value === value);
      if (!nextMode) return;
      setDraft((current) => {
        const fresh = requestFor(medium, spec, nextMode, offerings, current.request.prompt, defaults);
        return {
          ...current,
          mode: value,
          inputs: [],
          request: { ...fresh, aspect: current.request.aspect, resolution: current.request.resolution },
        };
      });
    },
    [medium, modes, offerings, spec],
  );

  // Takes a newer reading of a generation. One that ended costing less than was quoted gives the rest back.
  const known = useRef(generations);
  known.current = generations;
  const settle = useCallback(
    (updates: ReadonlyArray<Generation | null>) => {
      const fresh = updates.filter((update): update is Generation => update !== null);
      const back = fresh.reduce((total, update) => {
        const before = known.current.find((entry) => entry.id === update.id);
        return before && !before.credits_final && update.credits_final ? total + Math.max(0, before.credits_charged - update.credits_charged) : total;
      }, 0);
      if (back > 0) add(back);
      setGenerations((current) => current.map((entry) => fresh.find((update) => update.id === entry.id) ?? entry));
    },
    [add],
  );

  // Work of this medium started before the page was opened is shown again, and followed.
  const listRef = useRef(listOpenGenerations);
  useEffect(() => {
    let gone = false;
    void listRef.current?.().then((open) => {
      if (gone) return;
      const here = open.filter((entry) => entry.request.kind === medium);
      setGenerations((current) => [...current, ...here.filter((entry) => !current.some((known) => known.id === entry.id))]);
    });
    return () => {
      gone = true;
    };
  }, [medium]);

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(async () => {
      const active = generations.filter((entry) => entry.state === "queued" || entry.state === "running");
      settle(await Promise.all(active.map((entry) => getRef.current(entry.id))));
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [pending, generations, settle]);

  const cancel = useCallback(
    async (target: Generation) => {
      const outcome = await cancelGeneration(target.id);
      if (!outcome) return;
      if ("refused" in outcome) {
        // It started in the meantime. The next reading shows it being made.
        settle([await getRef.current(target.id)]);
        return;
      }
      settle([outcome.generation]);
    },
    [cancelGeneration, settle],
  );

  const generate = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    try {
      const request = requestWithInputs(draft.request, slots, draft.inputs);
      const outcomes = await Promise.all(Array.from({ length: draft.variants }, () => createGeneration(request)));
      const created = outcomes.flatMap((outcome) => ("generation" in outcome ? [outcome.generation] : []));
      const refused = outcomes.find((outcome): outcome is { refused: string } => "refused" in outcome);
      charge(created.reduce((total, entry) => total + entry.credits_charged, 0));
      setGenerations((current) => [...created, ...current]);
      if (refused) setError(refused.refused);
    } catch {
      setError("That didn’t start. Nothing was charged — try again.");
    } finally {
      setSubmitting(false);
    }
  }, [charge, createGeneration, draft.inputs, draft.request, draft.variants, slots]);

  // The same request again, as a new job. A failed one is never run a second time under its own name.
  const retry = useCallback(
    async (source: Generation) => {
      setError(null);
      const outcome = await createGeneration(source.request);
      if ("refused" in outcome) {
        setError(outcome.refused);
        return;
      }
      charge(outcome.generation.credits_charged);
      setGenerations((current) => current.map((entry) => (entry.id === source.id ? outcome.generation : entry)));
    },
    [charge, createGeneration],
  );

  // Another like this one: its words and settings, and its inputs where this mode has a place for them.
  const reuse = useCallback(
    (source: Generation) => {
      const fits = offeringsFor(mode, offerings).some((offering) => offering.app === source.request.app);
      setDraft((current) => ({ ...current, inputs: fits ? inputsFrom(source, slots) : current.inputs, request: { ...requestWithInputs(source.request, [], []), app: fits ? source.request.app : current.request.app } }));
    },
    [mode, offerings, slots],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StudioHeader current={medium} characters={characters} onChange={onTabChange} hidden={MEDIUM_ORDER.filter((entry) => studioModes(entry, withdrawn).length === 0)} />

      <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-6 md:px-6 lg:flex-row lg:gap-6">
        <section aria-label="Composer" className="flex w-full shrink-0 flex-col gap-3 lg:w-[400px] lg:overflow-y-auto lg:pb-2">
          <DraftCard spec={spec} modes={modes} mode={mode} draft={draft} onChange={setDraft} onModeChange={changeMode} offerings={offerings} models={models} credits={cost} sources={sources} onGuest={signInHref ? () => window.location.assign(signInHref) : undefined} onSending={(on) => setSending((count) => count + (on ? 1 : -1))} />
          {guest ? (
            <p role="status" className="flex items-start gap-2 rounded-field bg-muted px-3.5 py-3 text-caption text-muted-foreground">
              <Info className="mt-px size-4 shrink-0" aria-hidden />
              <span>
                <Link href={signInHref} className="font-medium text-foreground underline underline-offset-2">Sign in or create an account</Link> to generate. Your
                draft stays here.
              </span>
            </p>
          ) : null}
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={guest || !ready || short}
            onClick={generate}
            aria-describedby={error ? "generate-error" : short ? "generate-short" : undefined}
          >
            {submitting ? "Starting…" : "Generate"}
            {cost === null ? null : (
              <span className="inline-flex items-center gap-1 font-mono text-body opacity-70">
                {money.ownerPays ? null : <Coins className="size-4" aria-hidden />}
                {quoted?.approximate ? <span>about</span> : null}
                <RollingNumber value={cost} format={money.figure} />
              </span>
            )}
          </Button>
          {/* Said beside the price, so it reads as being about the next one and not the one being made. */}
          {short && cost !== null ? (
            <p id="generate-short" role="status" className="px-1 text-caption text-muted-foreground">
              {shortfallWords(credits, cost, money)}{" "}
              <Link href="/studio/settings/plan" className="font-medium text-foreground underline underline-offset-2">{money.ownerPays ? "Budget" : "Plan and credits"}</Link>
            </p>
          ) : null}
          {available && !guest && (sending > 0 || missing.length > 0) ? (
            <p role="status" className="px-1 text-caption text-muted-foreground">
              {sending > 0 ? "Generate turns on when the upload finishes." : `Add ${/^[aeiou]/i.test(missing[0]?.label ?? "") ? "an" : "a"} ${missing[0]?.label.toLowerCase()} to generate.`}
            </p>
          ) : null}
          {available ? null : (
            <p role="status" className="rounded-field bg-muted px-3.5 py-3 text-caption text-muted-foreground">
              No compute operator on the network is offering {mode.fallbackApp.replace(/-/g, " ")} right now. You
              can still write your draft; Generate turns on when one comes online.
            </p>
          )}
          {error ? (
            <p id="generate-error" role="alert" className="px-1 text-caption text-destructive">
              {error}
            </p>
          ) : null}
        </section>

        <section aria-label="Results" className="min-h-[320px] min-w-0 flex-1 lg:overflow-y-auto">
          {generations.length === 0 ? (
            <div className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-card border border-dashed border-input px-6 text-center">
              <div className="mb-5 flex items-end gap-1.5" aria-hidden>
                <span className="h-10 w-[72px] rounded-[10px] bg-secondary" />
                <span className="h-14 w-[100px] rounded-[12px] bg-accent ring-1 ring-hairline" />
                <span className="h-10 w-[72px] rounded-[10px] bg-secondary" />
              </div>
              <h2 className="text-lead font-semibold text-foreground">{spec.empty.title}</h2>
              <p className="mt-1.5 max-w-[340px] text-body text-muted-foreground">{spec.empty.body}</p>
            </div>
          ) : (
            <ul className={cn("grid grid-cols-1 gap-4 sm:grid-cols-2", medium === "image" && "xl:grid-cols-3")}>
              <AnimatePresence initial={false}>
                {generations.map((generation) => (
                  <GenerationTile
                    key={generation.id}
                    generation={generation}
                    onReuse={reuse}
                    onCancel={cancel}
                    onRetry={retry}
                    reporting={reporting}
                  />
                ))}
              </AnimatePresence>
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
