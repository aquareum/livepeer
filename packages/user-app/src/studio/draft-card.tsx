"use client";

import type { AppModel, GenerationRequest, Offering } from "@livepeer/api-client/types";
import { Chip, EASE_OUT_EXPO, Popover, PopoverContent, PopoverTrigger, RollingNumber, Segmented, SurfacePart, cn } from "@livepeer/ui";
import { SlidersHorizontal } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { OfferingPicker } from "../home/offering-picker";
import { Frame } from "./frame";
import { MediaSlot, type SlotSources } from "./media-slot";
import { inputAppFor, offeringsFor, slotsFor, type MediumSpec, type ModeSpec, type SlotInput } from "./mediums";
import { ShapeMark } from "./shape-mark";

export interface Draft {
  mode: string;
  variants: number;
  /** The words and settings. The inputs are added from `inputs` when the draft is sent. */
  request: GenerationRequest;
  /** What fills each of the mode's slots, in their order. */
  inputs: Array<SlotInput | null>;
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

/** One draft: what to make, in words, with what it starts from above them and its settings below. */
export function DraftCard({ spec, modes, mode, draft, onChange, onModeChange, offerings, models, sources, onGuest, onSending }: DraftCardProps) {
  const { request } = draft;
  const set = (patch: Partial<GenerationRequest>) => onChange({ ...draft, request: { ...request, ...patch } });
  const slots = slotsFor(mode, offerings);
  const inputApp = inputAppFor(mode, offerings);
  const filled = draft.inputs.some(Boolean);
  // Once a draft has an input, only what can take one is on offer.
  const available = offeringsFor(mode, offerings).filter((offering) => !filled || !inputApp || offering.app === inputApp);
  const setInput = (index: number, value: SlotInput | null) => {
    const inputs = slots.map((_, at) => (at === index ? value : (draft.inputs[at] ?? null)));
    const has = inputs.some(Boolean);
    // A frame moves the draft to what can start from one; taking the last away moves it back.
    const app = !inputApp || has === filled ? request.app : has ? inputApp : (offeringsFor(mode, offerings)[0]?.app ?? mode.fallbackApp);
    onChange({ ...draft, inputs, request: { ...request, app } });
  };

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
            {slots.length > 0 ? (
              <motion.div
                key={draft.mode}
                initial={{ opacity: 0, scale: 0.97, filter: "blur(4px)" }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.98, filter: "blur(2px)", transition: { duration: 0.15 } }}
                transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                className="flex gap-2"
              >
                {slots.map((slot, index) => (
                  <MediaSlot key={`${slot.label}-${index}`} slot={slot} value={draft.inputs[index] ?? null} onChange={(value) => setInput(index, value)} onSending={onSending} sources={sources} onGuest={onGuest} />
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>
          <textarea
            value={request.prompt}
            maxLength={spec.promptLimit}
            onChange={(event) => set({ prompt: event.target.value })}
            aria-label="Prompt"
            placeholder={slots.length > 0 ? mode.placeholder : (mode.wordsPlaceholder ?? mode.placeholder)}
            rows={3}
            className="block field-sizing-content max-h-[336px] min-h-[84px] w-full resize-none bg-transparent text-[20px] font-medium leading-7 tracking-[-0.014em] text-foreground outline-none placeholder:text-subtle-foreground"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {available.length > 0 ? <OfferingPicker offerings={available} models={models} value={request.app} onValueChange={(app) => set({ app })} className={cn(SETTING, "pr-2.5")} /> : null}
            {spec.aspects ? (
              <Chip className={SETTING} aria-label={`Aspect ratio ${request.aspect}. Press to change.`} onClick={() => set({ aspect: next(spec.aspects ?? [], request.aspect) })}>
                <ShapeMark shape={request.aspect} />
                <span className="tabular-nums">{request.aspect}</span>
              </Chip>
            ) : null}
            {mode.durations && request.duration_seconds !== null ? (
              <Chip className={SETTING} aria-label={`Duration ${request.duration_seconds} seconds. Press to change.`} onClick={() => set({ duration_seconds: next(mode.durations ?? [], request.duration_seconds ?? 5) })}>
                <RollingNumber value={request.duration_seconds} format={(value) => `${value}\u00a0s`} />
              </Chip>
            ) : null}
            {spec.resolutions && request.resolution ? (
              <Chip className={SETTING} aria-label={`Resolution ${request.resolution}. Press to change.`} onClick={() => set({ resolution: next(spec.resolutions ?? [], request.resolution ?? "720p") })}>
                {request.resolution}
              </Chip>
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
