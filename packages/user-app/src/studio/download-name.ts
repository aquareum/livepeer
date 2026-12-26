import type { Generation } from "@livepeer/api-client/types";

/** A file name for something that was made: its first few words, and what kind of file it is. */
export function downloadName({ request, video }: Pick<Generation, "request" | "video">): string {
  const words = request.prompt.split(/\s+/).slice(0, 6).join("-").replace(/[^\p{L}\p{N}-]/gu, "").toLowerCase();
  return `${words || (video ? "video" : "picture")}.${video ? "mp4" : "png"}`;
}
