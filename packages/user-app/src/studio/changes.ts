import type { Generation, GenerationRequest, Offering } from "@livepeer/api-client/types";

import type { Footage } from "../media/film";
import { MEDIUMS, offeringsFor, onModel, studioModes, type Medium } from "./mediums";

/** What a finished shot can be asked for next, one press each. */
export const CHANGES = ["Make it night", "Let it snow", "Black and white, like old film"] as const;

/** What changes something of this medium: the first on offer in its Edit mode. Null when nothing here can. */
export function changerOf(medium: Medium, offerings: ReadonlyArray<Offering>, withdrawn: ReadonlyArray<string>): string | null {
  const edit = studioModes(medium, withdrawn).find((mode) => mode.slots.some(({ role, required }) => role === "source" && required));
  return edit ? (offeringsFor(edit, offerings)[0]?.app ?? null) : null;
}

/** The request that changes a finished shot, in its own shape and at its own length. Null for one that isn't in the library. */
export function changeRequest(shot: Generation, app: string, words: string): GenerationRequest | null {
  if (!shot.media_id) return null;
  const { kind, aspect, duration_seconds, resolution } = shot.request;
  return { ...onModel({ kind, app: shot.request.app, prompt: "", aspect, duration_seconds, resolution }, app), prompt: words.trim().slice(0, MEDIUMS[kind].promptLimit), aspect, duration_seconds, resolution, source: shot.media_id };
}

const sourceOf = (shot: Generation) => shot.inputs.find(({ role }) => role === "source");

/** The shot another was changed from, when this visit has it. */
export function changedFrom(shot: Generation, shots: ReadonlyArray<Generation>): Generation | null {
  const id = sourceOf(shot)?.media_id;
  return (id && shots.find(({ media_id }) => media_id === id)) || null;
}

/** What a shot looked like before it was changed. Null when it wasn't, or when there is nothing left to show of it. */
export function beforeOf(shot: Generation, shots: ReadonlyArray<Generation>): Footage | null {
  const earlier = changedFrom(shot, shots);
  if (earlier) return earlier;
  const source = sourceOf(shot);
  // A still of a video says too little about it to be held against the new one.
  return source?.image && source.kind === "image" ? { image: source.image, video: null, artwork: shot.artwork } : null;
}

/** Every finished take of a shot, the first one first, whichever of them it is asked about. */
export function takesOf(shot: Generation, shots: ReadonlyArray<Generation>): Generation[] {
  const first = (of: Generation): string => {
    const earlier = changedFrom(of, shots);
    return earlier && earlier.id !== of.id ? first(earlier) : of.id;
  };
  const root = first(shot);
  return shots.filter((entry) => entry.state === "succeeded" && first(entry) === root).sort((a, b) => a.created_at.localeCompare(b.created_at));
}
