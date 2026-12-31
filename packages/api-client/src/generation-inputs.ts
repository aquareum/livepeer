import { capabilityOf, referencesTo, takenBy } from "@livepeer/config/session-apps";

import type { GenerationInput, GenerationInputRole, GenerationRequest, MediaItem } from "./types";

/** Why a generation's input was refused. `code` is stable; the message is for the person. */
export class InputRefused extends Error {
  readonly code: "input_not_found" | "input_wrong_kind" | "input_not_allowed" | "input_required" | "input_unsuitable";

  constructor(code: InputRefused["code"], message: string) {
    super(message);
    this.name = "InputRefused";
    this.code = code;
  }
}

type InputKind = GenerationInput["kind"];

interface AppInputs {
  /** `needed` when it can't run without one. */
  first_frame?: true | "needed";
  last_frame?: true | "needed";
  /** How many reference images the capability takes. */
  references?: number;
  /** Set when it can't run without at least one of them. */
  referenceNeeded?: true;
  /** What the capability changes. It can't run without one. */
  source?: InputKind;
}

/**
 * What each capability takes beside the words, by what the input is for. Read from the runner standard's wire
 * profiles (`x-livepeer.inputs`), where the same input goes by a different field in each profile; the live
 * implementation maps a role to its profile's field. A capability not listed takes no input.
 */
export const APP_INPUTS: Readonly<Record<string, AppInputs>> = {
  "image-to-video": { first_frame: true, last_frame: true, references: 3 },
  "video-to-video": { source: "video", references: 1 },
  "image-edit": { source: "image", references: 1 },
};

/** What one app takes: its capability's inputs, or for a hosted model that takes fewer, its own. */
export function inputsOf(app: string): AppInputs {
  const usual = APP_INPUTS[capabilityOf(app)] ?? {};
  const own = takenBy(app);
  if (!own) return usual;
  return { ...(own.includes("source") && usual.source ? { source: usual.source } : {}), ...(own.includes("first_frame") ? { first_frame: "needed" } : {}), ...(own.includes("last_frame") ? { last_frame: "needed" } : {}), ...(referencesTo(app) > 0 ? { references: referencesTo(app) } : {}), ...(own.includes("reference") ? { referenceNeeded: true } : {}) };
}

const SAY: Record<GenerationInputRole, string> = { first_frame: "first frame", last_frame: "last frame", reference: "reference", source: "source" };
const TITLE: Record<GenerationInputRole, string> = { first_frame: "First frame", last_frame: "Last frame", reference: "Reference", source: "Source" };

/** An input is named by its library id, or by an address: a path on this instance or a link. */
const isAddress = (value: string): boolean => value.startsWith("/") || /^https?:\/\//.test(value);

/** The inputs a request names, in the order a tile shows them. */
function named(request: GenerationRequest): Array<{ role: GenerationInputRole; value: string }> {
  return [
    ...(request.source ? [{ role: "source" as const, value: request.source }] : []),
    ...(request.first_frame ? [{ role: "first_frame" as const, value: request.first_frame }] : []),
    ...(request.last_frame ? [{ role: "last_frame" as const, value: request.last_frame }] : []),
    ...(request.references ?? []).map((value) => ({ role: "reference" as const, value })),
  ];
}

/**
 * Checks a request's inputs against what its capability takes and the caller's library, and describes each
 * for a tile. Throws `InputRefused` before anything is charged.
 */
export function resolveInputs(request: GenerationRequest, library: ReadonlyArray<MediaItem>): GenerationInput[] {
  const takes = inputsOf(request.app);
  const inputs = named(request);
  const allowed: Record<GenerationInputRole, boolean> = { first_frame: !!takes.first_frame, last_frame: !!takes.last_frame, reference: (takes.references ?? 0) > 0, source: !!takes.source };
  for (const { role } of inputs) {
    if (!allowed[role]) throw new InputRefused("input_not_allowed", `${request.app} doesn't take a ${SAY[role]}. Remove it, or choose a mode that does.`);
  }
  const references = request.references?.length ?? 0;
  if (references > (takes.references ?? 0) && takes.references) {
    throw new InputRefused("input_not_allowed", takes.references === 1 ? `${request.app} takes one reference. Remove the others.` : `${request.app} takes up to ${takes.references} references. Remove the others.`);
  }
  if (takes.source && !request.source) throw new InputRefused("input_required", `Add the ${takes.source === "video" ? "video" : "picture"} to change. ${request.app} can't run without one.`);
  if (takes.referenceNeeded && references === 0) throw new InputRefused("input_required", "Add a photo of who should be in the video. This model can't run without one.");
  if (takes.first_frame === "needed" && !request.first_frame) throw new InputRefused("input_required", "Add the picture the shot starts from. This model can't run without one.");
  if (takes.last_frame === "needed" && !request.last_frame) throw new InputRefused("input_required", "Add the picture the shot ends on. This model can't run without one.");

  return inputs.map(({ role, value }) => {
    const wanted: InputKind = role === "source" ? (takes.source ?? "image") : "image";
    if (isAddress(value)) return { role, media_id: null, kind: wanted, title: TITLE[role], image: wanted === "image" ? value : null };
    const item = library.find((entry) => entry.id === value);
    if (!item) throw new InputRefused("input_not_found", `The ${SAY[role]} isn't in your library. Choose it again.`);
    if (item.kind !== wanted) throw new InputRefused("input_wrong_kind", `The ${SAY[role]} has to be ${wanted === "video" ? "a video" : "a picture"}. “${item.title}” is ${item.kind === "audio" ? "audio" : item.kind === "video" ? "a video" : "a picture"}.`);
    return { role, media_id: item.id, kind: wanted, title: item.title, image: item.image };
  });
}

/** One line on what a result was made from, for its place in the library. Null when it was made from words alone. */
export function madeFrom(inputs: ReadonlyArray<GenerationInput>): string | null {
  const source = inputs.find((input) => input.role === "source");
  if (source) return `Edited from ${source.title}.`;
  const first = inputs.find((input) => input.role === "first_frame");
  const last = inputs.find((input) => input.role === "last_frame");
  if (first && last) return `Runs from ${first.title} to ${last.title}.`;
  if (first) return `Starts from ${first.title}.`;
  if (last) return `Ends on ${last.title}.`;
  const references = inputs.filter((input) => input.role === "reference").length;
  if (references > 0) return references === 1 ? "Follows 1 reference." : `Follows ${references} references.`;
  return null;
}

/** The still a result shows before it has one of its own: what it was changed from, or where it starts. */
export function stillFrom(inputs: ReadonlyArray<GenerationInput>): string | null {
  return inputs.find((input) => input.image)?.image ?? null;
}
