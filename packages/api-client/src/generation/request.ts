import { VIDEO_RESOLUTIONS, clipRulesFor, resolutionsFor, shapesFor, usualResolution } from "@livepeer/config/session-apps";

import type { GenerationRequest } from "../types";

/** The size a video is asked for in. One the model doesn't make becomes the next it does, and never a smaller one while there is a larger. */
function videoResolution(app: string, asked: unknown): GenerationRequest["resolution"] {
  const makes = resolutionsFor(app);
  const least = VIDEO_RESOLUTIONS.findIndex((resolution) => resolution === asked);
  if (least < 0) return usualResolution(app);
  return makes.find((resolution) => VIDEO_RESOLUTIONS.indexOf(resolution) >= least) ?? makes.at(-1) ?? makes[0];
}

const ASPECTS: ReadonlyArray<GenerationRequest["aspect"]> = ["16:9", "9:16", "1:1"];
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A generation request from what a caller sent: known fields only, with the same defaults wherever it is asked for. */
export function generationRequestFrom(kind: GenerationRequest["kind"], app: string, input: Readonly<Record<string, unknown>>): GenerationRequest {
  const references = Array.isArray(input.references) ? input.references.filter((entry): entry is string => typeof entry === "string" && entry.length > 0) : [];
  return {
    kind,
    app,
    prompt: text(input.prompt),
    aspect: shapesFor(app, ASPECTS).find((aspect) => aspect === input.aspect) ?? "16:9",
    // One that changes a video makes it as long as that video, whatever length is sent.
    duration_seconds: clipRulesFor(app) ? null : typeof input.duration_seconds === "number" ? input.duration_seconds : kind === "image" ? null : 5,
    resolution: kind === "video" ? videoResolution(app, input.resolution) : null,
    ...(input.negative_prompt ? { negative_prompt: text(input.negative_prompt) } : {}),
    ...(input.first_frame ? { first_frame: text(input.first_frame) } : {}),
    ...(input.last_frame ? { last_frame: text(input.last_frame) } : {}),
    ...(references.length > 0 ? { references } : {}),
    ...(input.source ? { source: text(input.source) } : {}),
  };
}
