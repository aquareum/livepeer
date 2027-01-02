"use client";

import type { AppModel, CharacterCast, Generation, GenerationRequest, Offering, Quote } from "@livepeer/api-client/types";
import { inputsOf } from "@livepeer/api-client/generation-inputs";
import { clipRulesFor, usualResolution } from "@livepeer/config/session-apps";
import { Button, cn } from "@livepeer/ui";
import { MotionConfig } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ResultReporting } from "../reporting/result-report";
import { useAccount } from "../shell/account";
import { useCredits } from "../shell/credits";
import { useLink } from "../shell/link";
import { changeRequest, changedFrom, changerOf, takesOf } from "./changes";
import { DraftCard, type Draft } from "./draft-card";
import type { SlotSources } from "./media-slot";
import { Shortfall } from "./shortfall";
import { MEDIUMS, MEDIUM_ORDER, castInput, choicesFor, inputAppFor, inputsFrom, missingInputs, offeringsFor, onModel, requestWithInputs, slotsFor, startingFrame, studioModes, type Medium, type MediumSpec, type ModeSpec, type StudioDefaults } from "./mediums";
import { Price } from "./price";
import { ShotStage } from "./shot-stage";
import { ShotStrip } from "./shot-strip";
import { isOpen, useShots } from "./shots";
import { StudioHeader, type StudioTab } from "./studio-header";

/** A line under the message box, on its middle like the choices above it. */
const NOTE = "mt-4 px-1 text-caption text-pretty text-muted-foreground md:text-center";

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
  /** Who the first draft is about: it starts from their portrait. */
  cast?: CharacterCast;
  /** The shape and length a new video starts at: the person's own, when they have any. */
  defaults?: StudioDefaults | null;
  /** What one result of this draft would cost, in credits, or why it can't be made as it is. */
  quote: (request: GenerationRequest) => Promise<Quote | { refused: string } | null>;
  /** Starts one. A refusal comes back as the words to show: not enough credits, too many in flight. */
  createGeneration: (request: GenerationRequest) => Promise<{ generation: Generation } | { refused: string }>;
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
}

function requestFor(medium: Medium, spec: MediumSpec, mode: ModeSpec, offerings: ReadonlyArray<Offering>, prompt: string, defaults: StudioDefaults | null): GenerationRequest {
  const frame = startingFrame(medium, spec, mode, defaults);
  const app = choicesFor(mode, offerings, false)[0]?.app ?? mode.fallbackApp;
  const request: GenerationRequest = { kind: medium, app, prompt, aspect: frame.aspect, duration_seconds: frame.durationSeconds, resolution: spec.resolutions ? usualResolution(app) : null };
  return onModel(request, app);
}

export function StudioScreen({ medium, onTabChange, offerings, withdrawn = [], models, initialPrompt = "", cast, quote, createGeneration, cancelGeneration, listOpenGenerations, inputs: sources, signInHref, defaults = null, reporting }: StudioScreenProps) {
  const Link = useLink();
  const guest = signInHref !== undefined;
  const spec = MEDIUMS[medium];
  const { credits, charge } = useCredits();
  const account = useAccount();
  const { shots, ready: finished, follow, update, forget, watch, hasSeen } = useShots();
  const modes = studioModes(medium, withdrawn);
  const firstMode = modes[0] as ModeSpec;
  const [draft, setDraft] = useState<Draft>(() => {
    const request = requestFor(medium, spec, firstMode, offerings, initialPrompt, defaults);
    const castApp = inputAppFor(firstMode, offerings);
    const inputs = cast?.image && castApp && firstMode.slots[0]?.role === "first_frame" ? [castInput({ name: cast.name, image: cast.image })] : [];
    // A portrait is tall, so the shot is too.
    return { mode: firstMode.value, variants: 1, inputs, request: castApp && inputs.length > 0 ? { ...onModel(request, castApp), aspect: "9:16" } : request };
  });
  const [sending, setSending] = useState(0);
  // What is on the surface in place of the draft. Someone who left while something was being made comes back to it, unless they came with new words.
  const [staged, setStaged] = useState<ReadonlyArray<string>>(() => {
    if (initialPrompt || cast) return [];
    const mine = shots.filter(({ request }) => request.kind === medium);
    const back = finished?.request.kind === medium && !hasSeen(finished.id) ? finished : mine.find(isOpen);
    return back ? [back.id] : [];
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => watch(medium), [watch, medium]);

  const mode = modes.find((entry) => entry.value === draft.mode) ?? firstMode;
  const available = offeringsFor(mode, offerings).length > 0;
  const slots = slotsFor(mode, offerings, draft.request.app, draft.people ?? 1);
  const missing = missingInputs(slots, draft.inputs);
  // Asked of the instance, and again when what the price depends on changes. Null until it answers.
  const [quoted, setQuoted] = useState<Quote | null>(null);
  const [unsuitable, setUnsuitable] = useState<string | null>(null);
  // A changed video is as long as the one it is made from, so there is no price until there is one.
  const byLength = clipRulesFor(draft.request.app) !== null;
  const pricedSource = byLength ? (draft.inputs[slots.findIndex(({ role }) => role === "source")]?.id ?? null) : null;
  const quoteRef = useRef(quote);
  quoteRef.current = quote;
  const { kind: pricedKind, app: pricedApp, duration_seconds: pricedSeconds, resolution: pricedResolution } = draft.request;
  const asked = pricedSource === null ? draft.request : { ...draft.request, source: pricedSource };
  const priced = useRef(asked);
  priced.current = asked;
  useEffect(() => {
    let gone = false;
    setUnsuitable(null);
    // Another video or model is another price: the last one isn't left on the button while it is asked for.
    if (byLength) setQuoted(null);
    if (byLength && pricedSource === null) return;
    void quoteRef.current(priced.current).then((answer) => {
      if (gone) return;
      const refused = answer && "refused" in answer ? answer.refused : byLength && answer === null ? "The price couldn’t be read. Take the video out and add it again to retry." : null;
      setUnsuitable(refused);
      setQuoted(answer && "refused" in answer ? null : answer);
    });
    return () => {
      gone = true;
    };
  }, [pricedKind, pricedApp, pricedSeconds, pricedResolution, pricedSource, byLength]);
  const cost = quoted === null ? null : quoted.credits * draft.variants;
  const ready = available && (draft.request.prompt.trim().length > 0 || inputsOf(draft.request.app).referenceNeeded === true) && (!byLength || quoted !== null) && !submitting && sending === 0 && missing.length === 0;
  const short = !guest && quoted !== null && (!quoted.affordable || (cost ?? 0) > Math.min(credits, quoted.limit_left ?? Infinity));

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
          people: 1,
          request: { ...fresh, aspect: current.request.aspect, resolution: onModel(current.request, fresh.app).resolution },
        };
      });
    },
    [defaults, medium, modes, offerings, spec],
  );

  // Work of this medium started somewhere else is shown too, and followed.
  const listRef = useRef(listOpenGenerations);
  const untouched = useRef(initialPrompt === "" && !cast);
  // A draft can start from a mode or a file as well as from words, and nothing takes its place once it has.
  untouched.current &&= draft.request.prompt === "" && draft.mode === firstMode.value && !draft.inputs.some(Boolean) && sending === 0 && staged.length === 0;
  useEffect(() => {
    let gone = false;
    void listRef.current?.().catch(() => []).then((open) => {
      const here = open.filter(({ request }) => request.kind === medium);
      const [newest] = here;
      if (gone || !newest) return;
      follow(here);
      if (untouched.current) setStaged([newest.id]);
    });
    return () => {
      gone = true;
    };
  }, [medium, follow]);

  const cancel = async (targets: ReadonlyArray<Generation>) => {
    const outcomes = await Promise.all(targets.map(({ id }) => cancelGeneration(id)));
    // One that was refused started in the meantime, and the next reading shows it being made.
    for (const [index, outcome] of outcomes.entries()) {
      const target = targets[index];
      if (!target || !outcome || "refused" in outcome) continue;
      update(outcome.generation);
      forget(target.id);
      // A change that was called off leaves the one it was asked of.
      const earlier = changedFrom(target, shots);
      setStaged((current) => current.flatMap((id) => (id !== target.id ? [id] : earlier ? [earlier.id] : [])));
    }
  };

  const generate = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const request = requestWithInputs(draft.request, slots, draft.inputs);
      const outcomes = await Promise.all(Array.from({ length: draft.variants }, () => createGeneration(request)));
      const created = outcomes.flatMap((outcome) => ("generation" in outcome ? [outcome.generation] : []));
      const refused = outcomes.find((outcome): outcome is { refused: string } => "refused" in outcome);
      charge(created.reduce((total, entry) => total + entry.credits_charged, 0));
      follow(created);
      if (created.length > 0) setStaged(created.map(({ id }) => id));
      if (refused) setError(refused.refused);
    } catch {
      setError("That didn’t start. Nothing was charged — try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // The same request again, as a new job. A failed one is never run a second time under its own name.
  const retry = async (source: Generation) => {
    setError(null);
    const outcome = await createGeneration(source.request).catch(() => ({ refused: "That didn’t start. Nothing was charged — try again." }));
    if ("refused" in outcome) return setError(outcome.refused);
    charge(outcome.generation.credits_charged);
    follow([outcome.generation]);
    forget(source.id);
    setStaged((current) => current.map((id) => (id === source.id ? outcome.generation.id : id)));
  };

  // The same shot with something different about it, as a new one: the one it is asked of stays.
  const changer = guest ? null : changerOf(medium, offerings, withdrawn);
  const change = changer ? {
    quote: async (shot: Generation) => {
      const request = changeRequest(shot, changer, "");
      return request ? quote(request) : null;
    },
    make: async (shot: Generation, words: string) => {
      const request = changeRequest(shot, changer, words);
      if (!request) return;
      setError(null);
      const outcome = await createGeneration(request).catch(() => ({ refused: "That didn’t start. Nothing was charged — try again." }));
      if ("refused" in outcome) return setError(outcome.refused);
      charge(outcome.generation.credits_charged);
      follow([outcome.generation]);
      setStaged([outcome.generation.id]);
    },
  } : undefined;

  // Another like this one: its words and settings, and its inputs where this mode has a place for them.
  const reuse = (source: Generation) => {
    const fits = offeringsFor(mode, offerings).some((offering) => offering.app === source.request.app);
    // Every slot its model has, whoever the draft was of before.
    const places = slotsFor(mode, offerings, source.request.app);
    const people = source.inputs.filter(({ role }) => role === "reference").length > 1 ? 2 : 1;
    setDraft((current) => ({ ...current, ...(fits ? { people, inputs: inputsFrom(source, places) } : {}), request: onModel(requestWithInputs(source.request, [], []), fits ? source.request.app : current.request.app) }));
    show([]);
  };

  const show = (ids: ReadonlyArray<string>) => {
    setStaged(ids);
    setError(null);
  };

  const another = () => {
    setDraft((current) => ({ ...current, inputs: [], people: 1, request: { ...current.request, prompt: "", app: choicesFor(mode, offerings, false)[0]?.app ?? mode.fallbackApp } }));
    show([]);
  };

  const stage = shots.filter(({ id }) => staged.includes(id));
  // One shot's other versions are on the surface with it.
  const shownAbove = new Set([...staged, ...(stage.length === 1 && stage[0] ? takesOf(stage[0], shots).map(({ id }) => id) : [])]);
  const lit = stage.find(({ state, request }) => state === "succeeded" && request.kind !== "audio");
  const step = stage.length > 0 ? staged.join(" ") : "ask";
  // Each step is read from its heading, whoever moved it on. The one that is leaving is still there, before the new one.
  const surface = useRef<HTMLDivElement>(null);
  const before = useRef(step);
  useEffect(() => {
    if (before.current === step) return;
    before.current = step;
    [...(surface.current?.querySelectorAll<HTMLElement>("h2") ?? [])].at(-1)?.focus({ preventScroll: true });
    surface.current?.scrollIntoView({ block: "nearest" });
  }, [step]);

  const composer = (
    <>
      <h2 tabIndex={-1} className="sr-only">What to make</h2>
      <DraftCard spec={spec} modes={modes} mode={mode} draft={draft} onChange={setDraft} onModeChange={changeMode} offerings={offerings} models={models} sources={sources} onGuest={signInHref ? () => window.location.assign(signInHref) : undefined} onSending={(on) => setSending((count) => count + (on ? 1 : -1))} action={
        <Button variant={ready && !short ? "primary" : "secondary"} className={cn("h-11 max-md:w-full md:ml-2 md:h-9 md:pl-3.5 md:pr-3", !(ready && !short) && "bg-active text-muted-foreground disabled:opacity-100")} disabled={guest || !ready || short} onClick={() => void generate()} aria-describedby={error ? "generate-error" : short ? "generate-short" : undefined}>
          {submitting ? "Starting…" : "Generate"}
          {cost === null ? null : <Price credits={cost} approximate={quoted?.approximate} />}
        </Button>
      } />
      {guest ? (
        <p role="status" className={NOTE}>
          <Link href={signInHref} className="font-medium text-foreground underline underline-offset-2">Sign in or create an account</Link> to generate. Your draft stays here.
        </p>
      ) : null}
      {/* Said beside the price, so it reads as being about the next one and not the one being made. */}
      {short && cost !== null ? (
        <p id="generate-short" role="status" className={NOTE}>
          <Shortfall cost={cost} limitLeft={quoted?.limit_left} />
        </p>
      ) : account?.low ? (
        <p role="status" className={NOTE}>
          <span className="text-caution">{account.name} is running low.</span>{" "}
          <Link href="/studio/settings/plan" className="font-medium text-foreground underline underline-offset-2">{account.paid_by === "instance" ? "Budget" : "Plan and credits"}</Link>
        </p>
      ) : null}
      {available && !guest && (sending > 0 || missing.length > 0) ? (
        <p role="status" className={NOTE}>
          {sending > 0 ? "Generate turns on when the upload finishes." : `Add ${missing[0]?.add ?? `${/^[aeiou]/i.test(missing[0]?.label ?? "") ? "an" : "a"} ${missing[0]?.label.toLowerCase()}`} to generate.`}
        </p>
      ) : null}
      {available && unsuitable && missing.length === 0 && sending === 0 ? <p role="alert" className={cn(NOTE, "text-destructive")}>{unsuitable}</p> : null}
      {available ? null : (
        <p role="status" className={NOTE}>
          No compute operator on the network is offering {mode.fallbackApp.replace(/-/g, " ")} right now. You can still write your draft; Generate turns on when one comes online.
        </p>
      )}
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StudioHeader current={medium} onChange={onTabChange} hidden={MEDIUM_ORDER.filter((entry) => studioModes(entry, withdrawn).length === 0)} />
      <div className="mx-auto w-full max-w-[768px] px-4 pb-10 pt-1 md:px-6">
        <div ref={surface} className="relative isolate scroll-mt-4 md:scroll-mt-[calc(var(--page-bar)+16px)]">
          <MotionConfig reducedMotion="user">
            {stage.length > 0 ? <ShotStage key={step} spec={spec} shots={stage} lit={lit} onCancel={(targets) => void cancel(targets)} onRetry={(shot) => void retry(shot)} onReuse={reuse} onAnother={another} onChoose={(shot) => show([shot.id])} change={change} reporting={reporting} /> : composer}
            {error ? <p id="generate-error" role="alert" className={cn(NOTE, "text-destructive")}>{error}</p> : null}
          </MotionConfig>
        </div>
        {/* Someone signed out is told once, above, what comes next. */}
        {guest ? null : (
          <ShotStrip
            spec={spec}
            kind={medium}
            shots={shots.filter(({ id, request, failure }) => request.kind === medium && !shownAbove.has(id) && failure?.code !== "cancelled")}
            above={new Set(shots.filter(({ id }) => shownAbove.has(id)).flatMap(({ media_id }) => (media_id ? [media_id] : [])))}
            onChoose={(shot) => show([shot.id])}
            loadLibrary={sources?.loadLibrary}
          />
        )}
      </div>
    </div>
  );
}
