import type { GenerationRequest } from "../types";

const ASPECTS: ReadonlyArray<GenerationRequest["aspect"]> = ["16:9", "9:16", "1:1"];
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A generation request from what a caller sent: known fields only, with the same defaults wherever it is asked for. */
export function generationRequestFrom(kind: GenerationRequest["kind"], app: string, input: Readonly<Record<string, unknown>>): GenerationRequest {
  const references = Array.isArray(input.references) ? input.references.filter((entry): entry is string => typeof entry === "string" && entry.length > 0) : [];
  return {
    kind,
    app,
    prompt: text(input.prompt),
    aspect: ASPECTS.find((aspect) => aspect === input.aspect) ?? "16:9",
    duration_seconds: typeof input.duration_seconds === "number" ? input.duration_seconds : kind === "image" ? null : 5,
    resolution: kind === "video" ? (input.resolution === "1080p" ? "1080p" : "720p") : null,
    ...(input.negative_prompt ? { negative_prompt: text(input.negative_prompt) } : {}),
    ...(input.first_frame ? { first_frame: text(input.first_frame) } : {}),
    ...(input.last_frame ? { last_frame: text(input.last_frame) } : {}),
    ...(references.length > 0 ? { references } : {}),
    ...(input.source ? { source: text(input.source) } : {}),
  };
}
