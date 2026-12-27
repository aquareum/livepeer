import type { GenerationRequest } from "../types";

type Look = Pick<GenerationRequest, "kind" | "aspect" | "prompt">;

/** Prompts the boat suits better than the fox. */
const ON_WATER = /\b(boat|ship|sail\w*|sea|ocean|lake|river|water|harbou?r|beach|wave|tide|coast|shore|fish\w*|rain\w*)\b/i;

/**
 * What a sample instance gives back for a request: a clip or a still that the network really made, kept in
 * `apps/web/public/samples`, in the shape that was asked for. It isn't what was described, so whoever shows it says so.
 */
export function sampleOf({ kind, aspect, prompt }: Look): { image: string | null; video: string | null } {
  if (kind === "audio") return { image: null, video: null };
  const shape = { "16:9": "", "1:1": "-square", "9:16": "-tall" }[aspect];
  // The fox walks the width of the frame, so only the boat is kept in the narrower shapes.
  const name = shape || ON_WATER.test(prompt) ? `sailboat${shape}` : "fox";
  return kind === "video" ? { image: null, video: `/samples/${name}.mp4` } : { image: `/samples/${name}.webp`, video: null };
}
