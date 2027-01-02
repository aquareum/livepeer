import { inputsOf } from "@livepeer/api-client/generation-inputs";
import type { Generation, GenerationInputRole, GenerationRequest, MediaItem, MediaKind, Offering, StudioMedium, StudioModeModel, StudioSlot } from "@livepeer/api-client/types";
import { capabilityOf, clipRulesFor, isOutclassed, isSessionApp, lengthsFor, resolutionsFor, shapesFor, studioRank, usualResolution } from "@livepeer/config/session-apps";
import { AudioLines, Clapperboard, Film, Image as ImageIcon, ImagePlus, Images, type LucideIcon } from "lucide-react";

import { capabilityEntry } from "../lib/capability-menu";
import { amountOf, figureOf, type MoneyShown } from "../shell/money";

export type Medium = MediaKind;

/** The shapes a picture or a video is made in. */
export type Shape = "16:9" | "9:16" | "1:1";

export interface SlotSpec {
  /** What the input is for, which is the request field it fills. */
  role: GenerationInputRole;
  label: string;
  icon: LucideIcon;
  accepts: Array<"image" | "video">;
  compact?: boolean;
  /** What it is called, and what to add, on a model that can't run without it. */
  whenNeeded?: { label: string; add: string };
  /** What to add, where its label doesn't say it. */
  add?: string;
  /** What it is called, and what to add, when two people are swapped. A slot with only this is shown for the second. */
  whenTwo?: { label: string; add: string };
  /** Generate stays off until this one is filled. */
  required?: boolean;
}

export interface ModeSpec {
  value: string;
  label: string;
  placeholder: string;
  /** The placeholder where inputs can't be added yet, when `placeholder` mentions them. */
  wordsPlaceholder?: string;
  slots: SlotSpec[];
  /** Which discovered apps this mode can run. */
  apps: RegExp;
  /** Used for the request when discovery has no matching app, so the draft can still be written. */
  fallbackApp: string;
  /** The capability a draft runs once it has an input, where the mode also works from words alone. */
  inputApp?: string;
  durations?: number[];
  /** Prompts to try, one press each. One that swaps people also moves the draft to a model that does. */
  starters?: ReadonlyArray<Starter>;
  /** The mode only makes sense with an input: a source to edit, or references to follow. */
  needsInput?: boolean;
}

export interface Starter {
  label: string;
  /** Words put in the prompt, whole or to go on from. */
  words: string;
  /** How many people it swaps, each with a photo of their own. Without it, it runs on a model that swaps nobody. */
  people?: 1 | 2;
}

export interface MediumSpec {
  label: string;
  icon: LucideIcon;
  modes: ModeSpec[];
  aspects: Shape[] | null;
  resolutions: Array<"720p" | "1080p"> | null;
  promptLimit: number;
  /** How many at once. */
  maxVariants: number;
  noun: string;
  /** What starts the next one, and what the ones already made are called. */
  another: string;
  yours: string;
  empty: { title: string; body: string };
}

/** The lengths a video can be asked for in. */
const VIDEO_SECONDS = [5, 10, 15];

const frame: SlotSpec = { role: "first_frame", label: "First frame", icon: ImagePlus, accepts: ["image"] };
const reference: SlotSpec = { role: "reference", label: "Reference", icon: Images, accepts: ["image"], compact: true };

/** The shape and length a person likes a new video to start at. */
export interface StudioDefaults {
  aspect: Shape;
  durationSeconds: number;
}

/**
 * What a draft starts at. A person's default shape and length are about video, so only the video studio takes
 * them, and only where the medium lists that shape and the mode that length. Anything else starts at the
 * first the medium offers: a picture square, music at its shortest.
 */
export function startingFrame(medium: Medium, spec: Pick<MediumSpec, "aspects">, mode: Pick<ModeSpec, "durations">, defaults: StudioDefaults | null): { aspect: StudioDefaults["aspect"]; durationSeconds: number | null } {
  const mine = medium === "video" ? defaults : null;
  return {
    aspect: mine && spec.aspects?.includes(mine.aspect) ? mine.aspect : (spec.aspects?.[0] ?? "16:9"),
    durationSeconds: mine && mode.durations?.includes(mine.durationSeconds) ? mine.durationSeconds : (mode.durations?.[0] ?? null),
  };
}

export const MEDIUMS: Record<Medium, MediumSpec> = {
  video: {
    label: "Video",
    icon: Clapperboard,
    noun: "video generation",
    another: "New shot",
    yours: "Your shots",
    aspects: ["16:9", "9:16", "1:1"],
    resolutions: ["720p", "1080p"],
    promptLimit: 2500,
    maxVariants: 1,
    modes: [
      {
        value: "frames",
        label: "Frames",
        placeholder: "Describe the shot, or add a first and last frame…",
        wordsPlaceholder: "Describe the shot: subject, movement, light…",
        slots: [frame, { ...frame, role: "last_frame", label: "Last frame" }],
        apps: /^(text|image)-to-video$/,
        fallbackApp: "text-to-video",
        inputApp: "image-to-video",
        durations: VIDEO_SECONDS,
      },
      {
        value: "references",
        label: "References",
        placeholder: "Describe the scene and how the references should be used…",
        slots: [{ ...reference, required: true }, reference, reference],
        apps: /^image-to-video$/,
        fallbackApp: "image-to-video",
        durations: VIDEO_SECONDS,
        needsInput: true,
      },
      {
        value: "edit",
        label: "Edit",
        placeholder: "Describe what should change. The rest stays as it is…",
        slots: [
          { role: "source", label: "Video", icon: Film, accepts: ["video"], required: true },
          { role: "reference", label: "Guide image", icon: ImagePlus, accepts: ["image"], whenNeeded: { label: "New person", add: "a photo of the new person" }, whenTwo: { label: "1st person", add: "a photo for the person on the left" } },
          { role: "reference", label: "Second person", icon: ImagePlus, accepts: ["image"], whenTwo: { label: "2nd person", add: "a photo for the person on the right" } },
        ],
        starters: [
          { label: "Replace the main person", people: 1, words: "Replace the main person with the person in the photo. Keep everything else the same." },
          { label: "Replace two people", people: 2, words: "Replace the person on the left with the first photo, and the person on the right with the second." },
          { label: "Change only the face", people: 1, words: "Change only the main person’s face to the one in the photo. Keep their hair, body and clothes as they are." },
          { label: "Restyle it", words: "Restyle it as " },
          { label: "Change one thing", words: "Keep everything the same, but " },
        ],
        apps: /^video-to-video$/,
        fallbackApp: "video-to-video",
        durations: VIDEO_SECONDS,
        needsInput: true,
      },
    ],
    empty: {
      title: "Your shots land here",
      body: "Describe a shot and press Generate. Each one renders in place and is saved to your library.",
    },
  },
  image: {
    label: "Image",
    icon: ImageIcon,
    noun: "image generation",
    another: "New image",
    yours: "Your images",
    aspects: ["1:1", "16:9", "9:16"],
    resolutions: null,
    promptLimit: 1500,
    maxVariants: 4,
    modes: [
      {
        value: "create",
        label: "Create",
        placeholder: "Describe the image: subject, setting, light, style…",
        slots: [],
        apps: /^text-to-image$/,
        fallbackApp: "text-to-image",
      },
      {
        value: "edit",
        label: "Edit",
        placeholder: "Describe what to change, remove or combine…",
        slots: [
          { role: "source", label: "Source image", icon: ImagePlus, accepts: ["image"], required: true },
          { role: "reference", label: "Reference", icon: Images, accepts: ["image"] },
        ],
        apps: /^image-edit$/,
        fallbackApp: "image-edit",
        needsInput: true,
      },
    ],
    empty: {
      title: "Your images land here",
      body: "Useful as first frames: make a still here, then open it in Video to set it moving.",
    },
  },
  audio: {
    label: "Audio",
    icon: AudioLines,
    noun: "audio generation",
    another: "New audio",
    yours: "Your audio",
    aspects: null,
    resolutions: null,
    promptLimit: 4000,
    maxVariants: 1,
    modes: [
      {
        value: "music",
        label: "Music",
        placeholder: "Describe the music: mood, instruments, how it should build…",
        slots: [],
        apps: /^music$/,
        fallbackApp: "music",
        durations: [15, 30, 60],
      },
      {
        value: "voice",
        label: "Voice",
        placeholder: "Write the words to be spoken…",
        slots: [],
        apps: /^text-to-speech$/,
        fallbackApp: "text-to-speech",
      },
    ],
    empty: {
      title: "Your audio lands here",
      body: "Scores and narration for your shots. Anything made here can be laid under a video from the library.",
    },
  },
};

export const MEDIUM_ORDER: Medium[] = ["video", "image", "audio"];

export function isMedium(value: string): value is Medium {
  return (MEDIUM_ORDER as string[]).includes(value);
}

/** Whether an app takes anything in a role. */
function takes(app: string, role: GenerationInputRole): boolean {
  const inputs = inputsOf(app);
  return role === "reference" ? (inputs.references ?? 0) > 0 : Boolean(inputs[role]);
}

/** Whether an app can't start from words alone, in a mode where others can. */
const needsFrame = (app: string): boolean => inputsOf(app).first_frame === "needed";

/** The nearest a model comes to a length: the longest it makes within it, or its shortest. */
function lengthOn(app: string, seconds: number): number {
  const makes = lengthsFor(app, VIDEO_SECONDS);
  return makes.findLast((length) => length <= seconds) ?? makes[0] ?? seconds;
}

/**
 * A draft's request on another model. A size, length or shape someone chose is kept where that model makes it. Otherwise it
 * takes that model's usual size, the nearest length and a wide shape.
 */
export function onModel(request: GenerationRequest, app: string): GenerationRequest {
  if (request.kind !== "video") return { ...request, app };
  const { resolution, duration_seconds: seconds, aspect } = request;
  const kept = resolution === null || (resolution !== usualResolution(request.app) && resolutionsFor(app).includes(resolution));
  return {
    ...request,
    app,
    aspect: shapesFor(app, [aspect])[0] ?? "16:9",
    resolution: kept ? resolution : usualResolution(app),
    duration_seconds: seconds === null || clipRulesFor(app) ? null : lengthOn(app, seconds),
  };
}

/**
 * What a draft in this mode runs once it has an input, when that differs from what it runs on words alone: the
 * first on offer that takes one, and one that also needs a last frame only when nothing else does. Null when the
 * mode has one capability either way, or when nothing on offer can take an input.
 */
export function inputAppFor(mode: ModeSpec, offerings: ReadonlyArray<Offering>): string | null {
  if (!mode.inputApp) return null;
  const fits = offeringsFor(mode, offerings).filter((offering) => capabilityOf(offering.app) === mode.inputApp);
  return (fits.find((offering) => inputsOf(offering.app).last_frame !== "needed") ?? fits[0])?.app ?? null;
}

/** What a draft can choose between: once it has an input, only what takes one, and until then only what can do without. */
export function choicesFor(mode: ModeSpec, offerings: ReadonlyArray<Offering>, filled: boolean): Offering[] {
  const all = offeringsFor(mode, offerings);
  if (!mode.inputApp) return all;
  const fits = all.filter(({ app }) => (filled ? capabilityOf(app) === mode.inputApp : !needsFrame(app)));
  return fits.length > 0 ? fits : all;
}

/**
 * The slots a mode shows: those that what the draft runs on takes, or would once it has an input. None when its
 * inputs need a capability nobody offers. `people` is how many are being swapped: a second one's photo is needed
 * for two, not shown for one, and optional where nobody has said.
 */
export function slotsFor(mode: ModeSpec, offerings: ReadonlyArray<Offering>, app?: string, people?: 1 | 2): SlotSpec[] {
  const first = choicesFor(mode, offerings, false)[0]?.app ?? mode.fallbackApp;
  const chosen = app ?? first;
  const taker = mode.inputApp && capabilityOf(chosen) !== mode.inputApp ? inputAppFor(mode, offerings) : chosen;
  if (!taker || (mode.inputApp && !inputAppFor(mode, offerings))) return [];
  const { referenceNeeded: swaps, ...frames } = inputsOf(chosen);
  return mode.slots.flatMap((slot) => {
    if (!takes(taker, slot.role)) return [];
    if (slot.role === "first_frame" || slot.role === "last_frame") return [frames[slot.role] === "needed" ? { ...slot, required: true } : slot];
    const second = slot.whenTwo !== undefined && slot.whenNeeded === undefined;
    if (second && (!swaps || people === 1)) return [];
    if (swaps && people === 2 && slot.whenTwo) return [{ ...slot, ...slot.whenTwo, required: true }];
    return [swaps && slot.whenNeeded ? { ...slot, ...slot.whenNeeded, required: true } : slot];
  });
}

/** What fills a slot: something in the library, as much of it as the slot shows and the request names. */
export interface SlotInput {
  id: string;
  title: string;
  image: string | null;
  /** The video itself, when it is one this instance can play: its opening frame is shown. */
  video?: string | null;
  /** How long a video is. */
  seconds?: number | null;
  /** The shape a changed video keeps. */
  aspect?: Shape;
  /** Whose portrait it is, when it is a character's. */
  who?: string;
}

/** A character cast in a shot: it starts from their portrait, which goes by its address. */
export function castInput({ name, image }: { name: string; image: string }): SlotInput {
  return { id: image, title: name, image, who: name };
}

/** A library item as a slot's input, or null when the slot can't take that kind of thing. */
export function fillSlot(slot: SlotSpec, item: MediaItem): SlotInput | null {
  return item.kind !== "audio" && slot.accepts.includes(item.kind) ? { id: item.id, title: item.title, image: item.image, ...(item.kind === "video" ? { video: item.video, seconds: item.duration_seconds, aspect: item.aspect } : {}) } : null;
}

/** A draft's inputs once it runs on another model. A guide picture isn't a person to swap in, or the other way round, so it goes. */
export function inputsOn(inputs: ReadonlyArray<SlotInput | null>, slots: ReadonlyArray<SlotSpec>, from: string, to: string): Array<SlotInput | null> {
  const same = (inputsOf(from).referenceNeeded === true) === (inputsOf(to).referenceNeeded === true);
  return inputs.map((input, index) => (same || slots[index]?.role !== "reference" ? input : null));
}

/** The slots still empty that Generate waits for. */
export function missingInputs(slots: ReadonlyArray<SlotSpec>, inputs: ReadonlyArray<SlotInput | null>): SlotSpec[] {
  return slots.filter((slot, index) => slot.required && !inputs[index]);
}

/** A draft's request with its slots' inputs on it, each under the field its role fills, by library id. */
export function requestWithInputs(request: GenerationRequest, slots: ReadonlyArray<SlotSpec>, inputs: ReadonlyArray<SlotInput | null>): GenerationRequest {
  const { first_frame: _first, last_frame: _last, references: _references, source: _source, ...words } = request;
  const id = (role: GenerationInputRole) => slots.flatMap((slot, index) => (slot.role === role && inputs[index] ? [inputs[index].id] : []));
  const references = id("reference");
  return {
    ...words,
    ...(id("first_frame")[0] ? { first_frame: id("first_frame")[0] } : {}),
    ...(id("last_frame")[0] ? { last_frame: id("last_frame")[0] } : {}),
    ...(references.length > 0 ? { references } : {}),
    ...(id("source")[0] ? { source: id("source")[0] } : {}),
  };
}

/** A made generation's inputs laid back into a mode's slots, for making another like it. A picture that isn't in the library goes by its address, as a character's does. */
export function inputsFrom(generation: Generation, slots: ReadonlyArray<SlotSpec>): Array<SlotInput | null> {
  const left = generation.inputs.filter((input) => input.media_id !== null || input.image !== null);
  return slots.map((slot) => {
    const at = left.findIndex((input) => input.role === slot.role && slot.accepts.includes(input.kind));
    const [found] = at < 0 ? [] : left.splice(at, 1);
    const id = found?.media_id ?? found?.image;
    return found && id ? { id, title: found.title, image: found.image } : null;
  });
}

/**
 * What a mode can run: single requests, and the session endpoints this app knows how to ask, each of which
 * stands in for a capability (`SESSION_APPS`). Session endpoints come first, in Create's order, so a new
 * draft starts on the first of them; the rest keep the network's order. An outclassed model is left out, unless
 * it is all there is for its work, or the others need a last frame too.
 */
export function offeringsFor(mode: ModeSpec, offerings: ReadonlyArray<Offering>): Offering[] {
  const able = offerings
    .filter((offering) => (offering.modes.includes("single-shot") || isSessionApp(offering.app)) && mode.apps.test(capabilityOf(offering.app)))
    // A model that takes less than its capability doesn't fit a mode built on what it leaves out.
    .filter((offering) => mode.slots.every((slot) => !slot.required || takes(offering.app, slot.role)));
  return able
    .filter(({ app }) => !isOutclassed(app) || !able.some((other) => !isOutclassed(other.app) && capabilityOf(other.app) === capabilityOf(app) && inputsOf(other.app).last_frame !== "needed"))
    .sort((a, b) => (studioRank(a.app) === studioRank(b.app) ? 0 : studioRank(a.app) < studioRank(b.app) ? -1 : 1));
}

/** A mode's key across mediums, as `video:text`. */
export const modeKey = (medium: Medium, mode: ModeSpec): string => `${medium}:${mode.value}`;

/**
 * The modes this instance has taken out of the studio: the network offers them, but the instance offers none of
 * what they run in Create, because the operator switched it off or placed it elsewhere. A mode the network
 * doesn't offer at all stays, shown as unavailable until an operator comes online.
 */
export function withdrawnModes(network: ReadonlyArray<Offering>, offered: ReadonlyArray<Offering>): string[] {
  return MEDIUM_ORDER.flatMap((medium) =>
    MEDIUMS[medium].modes.filter((mode) => offeringsFor(mode, network).length > 0 && offeringsFor(mode, offered).length === 0).map((mode) => modeKey(medium, mode)),
  );
}

/** A medium's modes, less those withdrawn. A medium left with none isn't offered. */
export function studioModes(medium: Medium, withdrawn: ReadonlyArray<string>): ModeSpec[] {
  return MEDIUMS[medium].modes.filter((mode) => !withdrawn.includes(modeKey(medium, mode)));
}

/** One model a mode can run, for a client or an agent choosing between them. */
function describeModel(mode: ModeSpec, offered: ReadonlyArray<Offering>, offering: Offering): StudioModeModel {
  const { app, name, description } = capabilityEntry(offering);
  const seconds = clipRulesFor(app)?.seconds;
  return { app, name, description, inputs: slotsFor(mode, offered, app).map(slotWords), clip_seconds: seconds ? { min: seconds[0], max: seconds[1] } : null };
}

const slotWords = (slot: SlotSpec): StudioSlot => ({ role: slot.role, label: slot.label, accepts: slot.accepts, required: slot.required ?? false });

/**
 * The studio as clients that can't run this file read it (the native apps): every medium and mode the instance
 * offers, with each mode's capability resolved against what the network offers now. `offered` is what the
 * instance offers in Create; it defaults to everything on the network.
 */
export function describeStudio(network: ReadonlyArray<Offering>, offered: ReadonlyArray<Offering> = network): StudioMedium[] {
  const withdrawn = withdrawnModes(network, offered);
  return MEDIUM_ORDER.flatMap((kind) => {
    const spec = MEDIUMS[kind];
    const modes = studioModes(kind, withdrawn);
    if (modes.length === 0) return [];
    return [{
      kind,
      label: spec.label,
      aspects: spec.aspects,
      resolutions: spec.resolutions,
      prompt_limit: spec.promptLimit,
      max_variants: spec.maxVariants,
      empty: spec.empty,
      modes: modes.map((mode) => {
        const resolved = offeringsFor(mode, offered);
        const app = choicesFor(mode, offered, false)[0]?.app ?? mode.fallbackApp;
        const inputApp = inputAppFor(mode, offered);
        return {
          value: mode.value,
          label: mode.label,
          placeholder: mode.placeholder,
          words_placeholder: mode.wordsPlaceholder ?? mode.placeholder,
          app,
          available: resolved.length > 0,
          durations: clipRulesFor(app) ? null : (mode.durations ?? null),
          models: resolved.map((offering) => describeModel(mode, offered, offering)),
          inputs: slotsFor(mode, offered).map(slotWords),
          input_app: inputApp && inputApp !== app ? inputApp : null,
          needs_input: mode.needsInput ?? false,
        };
      }),
    }];
  });
}

/**
 * Why Generate is off when the balance is short: what the person has and what this draft needs. When the
 * balance shown here would cover it, the instance has said no for another reason (the allocation is paused
 * or couldn't be read), and no numbers are given.
 */
export function shortfallWords(credits: number, cost: number, shown: MoneyShown = { ownerPays: false, inCredits: false, creditsPerUsd: 100, usageInAdmin: false }): string {
  return cost > credits ? `You have ${amountOf(credits, shown)}. This needs ${figureOf(cost, shown)}.` : `Your ${shown.ownerPays ? "budget" : "balance"} can’t pay for this right now.`;
}
