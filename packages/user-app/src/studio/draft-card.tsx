"use client";

import type { AppModel, GenerationRequest, Offering } from "@livepeer/api-client/types";
import { inputsOf } from "@livepeer/api-client/generation-inputs";
import { clipRulesFor, lengthsFor, resolutionsFor, shapesFor } from "@livepeer/config/session-apps";
import { Button, Chip, Popover, PopoverContent, PopoverTrigger, RollingNumber, cn } from "@livepeer/ui";
import { Clapperboard, GalleryHorizontalEnd, ImagePlus, Images, Mic, Music, SlidersHorizontal, UserRound, Wand2, X, type LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";

import { FrameDots } from "../home/frame-dots";
import { OfferingPicker } from "../home/offering-picker";
import { useLink } from "../shell/link";
import { land } from "./flight";
import { BOX, FRAME, Frame, SET } from "./frame";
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
  /** Starts it, at the end of the box. */
  action: ReactNode;
}

/** A setting to press, on the ground the words are written on. */
const SETTING = "h-10 rounded-tool border-transparent bg-transparent px-2.5 text-body font-normal text-muted-foreground md:h-9";
const MODE_ICON: Record<string, LucideIcon> = { frames: GalleryHorizontalEnd, references: Images, edit: Wand2, create: ImagePlus, music: Music, voice: Mic };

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

/** Who is in the shot: the portrait it starts from, standing in the frame. */
function Cast({ image, name, onRemove }: { image: string; name: string; onRemove: () => void }) {
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (place.current) land(place.current);
  }, []);
  return (
    <div className="absolute inset-0 grid place-items-center p-3">
      <div ref={place} data-clear className="relative aspect-[3/4] h-full max-w-full overflow-hidden rounded-tool ring-1 ring-hairline">
        {/* eslint-disable-next-line @next/next/no-img-element -- the character's own picture; the frame reserves its size */}
        <img src={image} alt={name} className="absolute inset-0 size-full object-cover" />
        <button type="button" onClick={onRemove} aria-label={`Without ${name}`} title={`Without ${name}`} className="absolute right-2 top-2 inline-flex size-[26px] items-center justify-center rounded-[6px] bg-black/65 text-white backdrop-blur-md transition-transform active:scale-[0.92]"><X className="size-3.5" /></button>
      </div>
    </div>
  );
}

/** One draft: what to make, in words, with what it starts from in the frame above them and its settings below. */
export function DraftCard({ spec, modes, mode, draft, onChange, onModeChange, offerings, models, sources, onGuest, onSending, action }: DraftCardProps) {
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
    const app = available.find((offering) => (inputsOf(offering.app).referenceNeeded === true) === (starter.people !== undefined))?.app;
    return app ? [{ ...starter, app }] : [];
  });
  const tried = starters.find(({ words }) => words === request.prompt);
  const prompt = useRef<HTMLTextAreaElement>(null);
  /** Another model. A prompt that was only tried goes when it asks for what the new one doesn't do. */
  const choose = (app: string) => {
    const moved = move(app);
    const lost = tried && (tried.people !== undefined) !== (inputsOf(app).referenceNeeded === true);
    onChange(lost ? { ...moved, people: 1, request: { ...moved.request, prompt: "" } } : moved);
  };

  const whole = slots.length === 1 ? slots[0] : undefined;
  const words = cast ? `What happens to ${cast.title}?` : swaps ? (draft.people === 2 ? "Say who becomes whom, or leave this empty to go from left to right…" : "Say who to swap, or leave this empty to swap the main person…") : slots.length > 0 ? mode.placeholder : (mode.wordsPlaceholder ?? mode.placeholder);
  return (
    <>
      <div className={cn(SET, request.kind === "audio" && "md:h-[168px]")}>
        <Frame className={cn("transition-[border-color] duration-200", request.kind === "audio" ? "h-[132px] w-full md:h-full" : FRAME[request.aspect])}>
          <FrameDots lit={Math.min(1, request.prompt.length / 70)} sound={request.kind === "audio"} />
          {cast?.image ? (
            <Cast image={cast.image} name={cast.title} onRemove={() => setInput(castAt, null)} />
          ) : whole ? (
            <MediaSlot place="frame" slot={whole} value={draft.inputs[0] ?? null} onChange={(value) => arrive(0, whole, value)} onSending={onSending} sources={sources} onGuest={onGuest} />
          ) : slots.length > 1 ? (
            <div className="absolute inset-0 flex items-center justify-center gap-2 px-4">
              {slots.map((slot, index) => (
                <div key={`${slot.label}-${index}`} data-clear className="flex min-w-0 max-w-[168px] flex-1">
                  <MediaSlot place="tile" slot={slot} value={draft.inputs[index] ?? null} onChange={(value) => arrive(index, slot, value)} onSending={onSending} sources={sources} onGuest={onGuest} />
                </div>
              ))}
            </div>
          ) : null}
        </Frame>
      </div>
      <div data-composer className={cn(BOX, "mt-3")}>
        <textarea
          ref={prompt}
          value={request.prompt}
          maxLength={spec.promptLimit}
          onChange={(event) => set({ prompt: event.target.value })}
          aria-label="Prompt"
          placeholder={words}
          rows={2}
          className="block field-sizing-content max-h-[220px] min-h-[60px] w-full resize-none bg-transparent px-2.5 pt-2 text-[17px] leading-[1.5] text-foreground outline-none placeholder:text-subtle-foreground"
        />
        {starters.length > 1 && (!request.prompt || tried) ? (
          <div role="group" aria-label="Prompts to try" className="scrollbar-none flex gap-1.5 overflow-x-auto px-2 pb-1 pt-1">
            {starters.map(({ label, words, app, people = 1 }) => (
              <Chip key={label} selected={tried?.label === label} aria-pressed={tried?.label === label} onClick={(event) => {
                // They are one row to swipe, which may have cut this one off.
                event.currentTarget.scrollIntoView({ block: "nearest", inline: "center" });
                const moved = move(app);
                // The second person's photo goes with them.
                onChange({ ...moved, people, inputs: people === 2 ? moved.inputs : moved.inputs.slice(0, 2), request: { ...moved.request, prompt: words } });
                // The words end where the person goes on.
                requestAnimationFrame(() => {
                  prompt.current?.focus();
                  prompt.current?.setSelectionRange(words.length, words.length);
                });
              }}>{label}</Chip>
            ))}
          </div>
        ) : null}
        <div className="mt-1.5 flex flex-wrap items-center gap-y-2">
          <div className="scrollbar-none flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto max-md:basis-full">
            {mode.inputApp && slots.length > 0 && !cast ? (
              // Leaving would lose what is here, so it is only for a draft with nothing in it yet.
              filled || request.prompt ? (
                <Button variant="ghost" size="icon" disabled aria-label="Add a character" className="md:size-9"><UserRound strokeWidth={1.6} /></Button>
              ) : (
                <Button asChild variant="ghost" size="icon" className="md:size-9"><Link href="/studio/characters" aria-label="Add a character"><UserRound strokeWidth={1.6} /></Link></Button>
              )
            ) : null}
            {available.length > 0 ? <OfferingPicker offerings={available} models={models} value={request.app} onValueChange={choose} className={cn(SETTING, "shrink-0 whitespace-nowrap pr-1.5")} /> : null}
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
              <Setting name={`Resolution ${request.resolution}`} options={resolutionsFor(request.app)} value={request.resolution} onChange={(resolution) => set({ resolution })}>{request.resolution}</Setting>
            ) : null}
            {spec.maxVariants > 1 ? (
              <Chip className={SETTING} aria-label={`${draft.variants} at once. Press to change.`} onClick={() => onChange({ ...draft, variants: (draft.variants % spec.maxVariants) + 1 })}>
                <RollingNumber value={draft.variants} format={(value) => `×${value}`} />
              </Chip>
            ) : null}
            {request.kind === "audio" ? null : (
              <Popover>
                <PopoverTrigger asChild><Chip aria-label="More settings" className={cn(SETTING, "w-10 justify-center px-0 md:w-9")}><SlidersHorizontal /></Chip></PopoverTrigger>
                <PopoverContent className="w-[300px] p-4">
                  <label htmlFor="negative-prompt" className="text-caption font-medium text-foreground">Leave out</label>
                  <p className="mt-0.5 text-caption text-subtle-foreground">Things the result should avoid.</p>
                  <textarea id="negative-prompt" rows={3} value={request.negative_prompt ?? ""} onChange={(event) => set({ negative_prompt: event.target.value })} placeholder="Text overlays, fast cuts…" className="mt-2 block w-full resize-none rounded-field bg-muted px-3 py-2 text-body outline-none placeholder:text-subtle-foreground" />
                </PopoverContent>
              </Popover>
            )}
          </div>
          {/* Said only when there is little room left. */}
          {request.prompt.length > spec.promptLimit * 0.9 ? <span className="px-2 text-caption tabular-nums text-subtle-foreground">{request.prompt.length}/{spec.promptLimit}</span> : null}
          {action}
        </div>
      </div>
      {modes.length > 1 ? (
        <div role="radiogroup" aria-label="What it starts from" className="scrollbar-none -mx-4 mt-3.5 flex gap-2 overflow-x-auto px-4 md:mx-0 md:justify-center md:px-0">
          {modes.map(({ value, label }) => {
            const Icon = MODE_ICON[value] ?? Clapperboard;
            const on = value === draft.mode;
            return <button key={value} type="button" role="radio" aria-checked={on} onClick={() => onModeChange(value)} className={cn("inline-flex h-[38px] shrink-0 items-center gap-2 rounded-full border px-3.5 text-body transition-colors duration-200", on ? "border-transparent bg-active text-foreground" : "border-hairline text-muted-foreground hover:bg-hover hover:text-foreground")}><Icon className="size-4" strokeWidth={1.6} aria-hidden />{label}</button>;
          })}
        </div>
      ) : null}
    </>
  );
}
