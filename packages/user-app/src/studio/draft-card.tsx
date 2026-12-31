"use client";

import type { AppModel, GenerationRequest, Offering } from "@livepeer/api-client/types";
import { inputsOf } from "@livepeer/api-client/generation-inputs";
import { clipRulesFor, lengthsFor, resolutionsFor, shapesFor } from "@livepeer/config/session-apps";
import { Button, Chip, EASE_OUT_EXPO, Popover, PopoverContent, PopoverTrigger, RollingNumber, Segmented, SurfacePart, cn } from "@livepeer/ui";
import { SlidersHorizontal, Users, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useLayoutEffect, useRef, type ReactNode } from "react";

import { OfferingPicker } from "../home/offering-picker";
import { useLink } from "../shell/link";
import { land } from "./flight";
import { Frame } from "./frame";
import { MediaSlot, type SlotSources } from "./media-slot";
import { choicesFor, inputAppFor, inputsOn, onModel, slotsFor, type MediumSpec, type ModeSpec, type SlotInput, type SlotSpec } from "./mediums";
import { ShapeMark } from "./shape-mark";

export interface Draft {
  mode: string;
  variants: number;
  /** The words and settings. The inputs are added from `inputs` when the draft is sent. */
  request: GenerationRequest;
  /** What fills each of the mode's slots, in their order. */
  inputs: Array<SlotInput | null>;
  /** How many people a swap is of. One until someone says two. */
  people?: 1 | 2;
}

export interface DraftCardProps {
  spec: MediumSpec;
  /** The modes the instance offers for this medium. */
  modes: ReadonlyArray<ModeSpec>;
  mode: ModeSpec;
  draft: Draft;
  onChange: (draft: Draft) => void;
  onModeChange: (mode: string) => void;
  offerings: ReadonlyArray<Offering>;
  models: ReadonlyArray<AppModel>;
  /** How a signed-in person fills a slot. Absent for a guest. */
  sources?: SlotSources | undefined;
  onGuest?: (() => void) | undefined;
  onSending: (sending: boolean) => void;
}

/** A setting to press, on the ground the words are written on. */
const SETTING = "h-9 border border-hairline bg-card px-3.5 text-[13px] text-foreground [&_svg]:text-muted-foreground";

function next<T>(options: ReadonlyArray<T>, current: T): T {
  return options[(options.indexOf(current) + 1) % options.length] ?? current;
}

/** One setting: pressed to move to its next choice, and only said where the model leaves no choice. */
function Setting<T>({ name, options, value, onChange, children }: { name: string; options: ReadonlyArray<T>; value: T; onChange: (value: T) => void; children: ReactNode }) {
  if (options.length < 2) return <span className={cn("inline-flex shrink-0 select-none items-center px-1.5 font-medium", SETTING, "border-transparent bg-transparent text-muted-foreground")}>{children}</span>;
  return (
    <Chip className={SETTING} aria-label={`${name}. Press to change.`} onClick={() => onChange(next(options, value))}>
      {children}
    </Chip>
  );
}

/** Who is in the shot: the portrait it starts from, at the size of the words beside it. */
function Cast({ image, name }: { image: string; name: string }) {
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (place.current) land(place.current);
  }, []);
  return (
    <div ref={place} className="relative aspect-[3/4] w-[108px] shrink-0 overflow-hidden rounded-media ring-1 ring-hairline sm:w-[148px]">
      {/* eslint-disable-next-line @next/next/no-img-element -- the character's own picture; the frame reserves its size */}
      <img src={image} alt={name} className="absolute inset-0 size-full object-cover" />
    </div>
  );
}

/** One draft: what to make, in words, with what it starts from above them and its settings below. */
export function DraftCard({ spec, modes, mode, draft, onChange, onModeChange, offerings, models, sources, onGuest, onSending }: DraftCardProps) {
  const Link = useLink();
  const { request } = draft;
  const set = (patch: Partial<GenerationRequest>) => onChange({ ...draft, request: { ...request, ...patch } });
  const slots = slotsFor(mode, offerings, request.app, draft.people ?? 1);
  const inputApp = inputAppFor(mode, offerings);
  const filled = slots.some((_, at) => draft.inputs[at]);
  // Once a draft has an input, only what can take one is on offer.
  const available = choicesFor(mode, offerings, filled);
  const setInput = (index: number, value: SlotInput | null) => {
    const inputs = slots.map((_, at) => (at === index ? value : (draft.inputs[at] ?? null)));
    const has = inputs.some(Boolean);
    // A frame moves the draft to what can start from one; taking the last away moves it back.
    const app = !inputApp || has === filled ? request.app : has ? inputApp : (choicesFor(mode, offerings, false)[0]?.app ?? mode.fallbackApp);
    // A changed video keeps the shape of the one it is made from.
    const aspect = slots[index]?.role === "source" ? value?.aspect : undefined;
    onChange({ ...draft, inputs, request: { ...onModel(request, app), ...(aspect ? { aspect } : {}) } });
  };
  const swaps = inputsOf(request.app).referenceNeeded === true;
  const move = (app: string) => ({ ...draft, inputs: inputsOn(draft.inputs, slots, request.app, app), request: onModel(request, app) });
  // A file lands some time after it was chosen: it joins the draft as it is by then, and not as it was.
  const latest = useRef({ slots, setInput, swaps });
  latest.current = { slots, setInput, swaps };
  const arrive = (index: number, { role, accepts }: SlotSpec, value: SlotInput | null) => {
    const now = latest.current.slots[index];
    if (now?.role === role && now.accepts.join() === accepts.join() && (role !== "reference" || latest.current.swaps === swaps)) latest.current.setInput(index, value);
  };

  const castAt = slots.findIndex((_, at) => draft.inputs[at]?.who);
  const cast = draft.inputs[castAt];
  const changes = clipRulesFor(request.app) !== null;
  const starters = (mode.starters ?? []).flatMap((starter) => {
    const app = available.find((offering) => (inputsOf(offering.app).referenceNeeded === true) === (starter.needsReference === true))?.app;
    return app ? [{ ...starter, app }] : [];
  });
  const tries = swaps ? (mode.swaps ?? []) : [];
  const tried = tries.find(({ people, words = "" }) => people === (draft.people ?? 1) && words === request.prompt);
  const prompt = useRef<HTMLTextAreaElement>(null);

  return (
    <>
      {modes.length > 1 ? (
        <SurfacePart className="mb-2.5">
          <Segmented label="Composer mode" size="sm" options={modes.map(({ value, label }) => ({ value, label }))} value={draft.mode} onValueChange={onModeChange} className="w-full [&>button]:flex-1" />
        </SurfacePart>
      ) : null}
      <Frame className="transition-colors duration-200 focus-within:border-input">
        <SurfacePart className="flex flex-col gap-3 px-4 pb-2.5 pt-4">
          <AnimatePresence mode="popLayout" initial={false}>
            {slots.length > 0 && !cast ? (
              <motion.div
                key={draft.mode}
                initial={{ opacity: 0, scale: 0.97, filter: "blur(4px)" }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.98, filter: "blur(2px)", transition: { duration: 0.15 } }}
                transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                className="flex gap-2"
              >
                {slots.map((slot, index) => (
                  <MediaSlot key={`${slot.label}-${index}`} slot={slot} value={draft.inputs[index] ?? null} onChange={(value) => arrive(index, slot, value)} onSending={onSending} sources={sources} onGuest={onGuest} />
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>
          <div className="flex gap-3.5">
          {cast?.image ? <Cast image={cast.image} name={cast.title} /> : null}
          <textarea
            ref={prompt}
            value={request.prompt}
            maxLength={spec.promptLimit}
            onChange={(event) => set({ prompt: event.target.value })}
            aria-label="Prompt"
            placeholder={cast ? `What happens to ${cast.title}?` : swaps ? (draft.people === 2 ? "Say who becomes whom, or leave this empty to go from left to right…" : "Say who to swap, or leave this empty to swap the main person…") : slots.length > 0 ? mode.placeholder : (mode.wordsPlaceholder ?? mode.placeholder)}
            rows={3}
            className="block field-sizing-content max-h-[336px] min-h-[84px] w-full min-w-0 resize-none bg-transparent text-[20px] font-medium leading-7 tracking-[-0.014em] text-foreground outline-none placeholder:text-subtle-foreground"
          />
          </div>
          {starters.length > 1 && (!request.prompt || tried) ? (
            <div role="group" aria-label="Ways to change it" className="flex flex-wrap gap-1.5">
              {starters.map(({ label, words = "", app, needsReference = false }) => (
                <Chip
                  key={label}
                  className={cn("h-9 px-3.5 text-[13px]", needsReference && swaps ? "bg-foreground text-background hover:bg-foreground hover:text-background" : "bg-muted text-foreground")}
                  aria-pressed={needsReference && swaps}
                  onClick={() => {
                    const moved = move(app);
                    onChange({ ...moved, people: 1, request: { ...moved.request, prompt: words } });
                    // The words end where the person goes on.
                    requestAnimationFrame(() => {
                      prompt.current?.focus();
                      prompt.current?.setSelectionRange(words.length, words.length);
                    });
                  }}
                >
                  {label}
                </Chip>
              ))}
            </div>
          ) : null}
          {tried ? (
            <Segmented
              label="Who to swap"
              size="sm"
              options={tries.map(({ label }) => ({ value: label, label }))}
              value={tried.label}
              onValueChange={(chosen) => {
                const { people, words = "" } = tries.find(({ label }) => label === chosen) ?? tried;
                // The second person's photo goes with them.
                onChange({ ...draft, people, inputs: people === 2 ? draft.inputs : draft.inputs.slice(0, 2), request: { ...request, prompt: words } });
              }}
              className="w-full border border-hairline bg-card sm:w-fit sm:self-start [&>button]:flex-1 sm:[&>button]:px-4"
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-1.5">
            {cast ? (
              <Chip className={SETTING} onClick={() => setInput(castAt, null)}><X />Without {cast.title}</Chip>
            ) : mode.inputApp && slots.length > 0 && !filled && !request.prompt ? (
              // Only before there are words, which leaving would lose.
              <Button asChild variant="ghost" className={SETTING}><Link href="/studio/characters"><Users />Add a character</Link></Button>
            ) : null}
            {available.length > 0 ? <OfferingPicker offerings={available} models={models} value={request.app} onValueChange={(app) => onChange(move(app))} className={cn(SETTING, "pr-2.5")} /> : null}
            {spec.aspects && !changes ? (
              <Setting name={`Aspect ratio ${request.aspect}`} options={shapesFor(request.app, spec.aspects)} value={request.aspect} onChange={(aspect) => set({ aspect })}>
                <ShapeMark shape={request.aspect} />
                <span className="tabular-nums">{request.aspect}</span>
              </Setting>
            ) : null}
            {mode.durations && request.duration_seconds !== null ? (
              <Setting name={`Duration ${request.duration_seconds} seconds`} options={request.kind === "video" ? lengthsFor(request.app, mode.durations) : mode.durations} value={request.duration_seconds} onChange={(duration_seconds) => set({ duration_seconds })}>
                <RollingNumber value={request.duration_seconds} format={(value) => `${value}\u00a0s`} />
              </Setting>
            ) : null}
            {spec.resolutions && request.resolution ? (
              <Setting name={`Resolution ${request.resolution}`} options={resolutionsFor(request.app)} value={request.resolution} onChange={(resolution) => set({ resolution })}>
                {request.resolution}
              </Setting>
            ) : null}
            {spec.maxVariants > 1 ? (
              <Chip className={SETTING} aria-label={`${draft.variants} at once. Press to change.`} onClick={() => onChange({ ...draft, variants: (draft.variants % spec.maxVariants) + 1 })}>
                <RollingNumber value={draft.variants} format={(value) => `×${value}`} />
              </Chip>
            ) : null}
            {request.kind === "audio" ? null : (
              <Popover>
                <PopoverTrigger asChild>
                  <Chip aria-label="More settings" className={cn(SETTING, "w-9 justify-center px-0")}>
                    <SlidersHorizontal />
                  </Chip>
                </PopoverTrigger>
                <PopoverContent className="w-[300px] p-4">
                  <label htmlFor="negative-prompt" className="text-caption font-medium text-foreground">
                    Leave out
                  </label>
                  <p className="mt-0.5 text-caption text-subtle-foreground">Things the result should avoid.</p>
                  <textarea
                    id="negative-prompt"
                    rows={3}
                    value={request.negative_prompt ?? ""}
                    onChange={(event) => set({ negative_prompt: event.target.value })}
                    placeholder="Text overlays, fast cuts…"
                    className="mt-2 block w-full resize-none rounded-field bg-muted px-3 py-2 text-body outline-none placeholder:text-subtle-foreground"
                  />
                </PopoverContent>
              </Popover>
            )}
            {/* Said only when there is little room left. */}
            {request.prompt.length > spec.promptLimit * 0.9 ? <span className="ml-auto text-caption tabular-nums text-subtle-foreground">{request.prompt.length}/{spec.promptLimit}</span> : null}
          </div>
        </SurfacePart>
      </Frame>
    </>
  );
}
