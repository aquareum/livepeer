/** A file name for something that was made or kept: its first few words, and what kind of file it is. */
export function downloadName({ words, video }: { words: string; video: boolean }): string {
  const name = words.split(/\s+/).slice(0, 6).join("-").replace(/[^\p{L}\p{N}-]/gu, "").toLowerCase();
  return `${name || (video ? "video" : "picture")}.${video ? "mp4" : "png"}`;
}
