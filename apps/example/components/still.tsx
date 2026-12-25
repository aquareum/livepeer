import type { Picture } from "@/lib/livepeer";

/** A picture, or where there is no file because the instance runs on sample data, the colours it gives in its place. */
export function Still({ picture: { image, title, hues } }: { picture: Pick<Picture, "image" | "title" | "hues"> }) {
  // The file is the instance's, and its address leads to storage this app doesn't know, so it isn't resized here.
  if (image) return <img className="still" src={image} alt={title} loading="lazy" />;
  const [from = 200, through = 240, to = 40] = hues;
  return <div className="still" role="img" aria-label={`Sample picture: ${title}`} style={{ background: `linear-gradient(160deg, oklch(0.75 0.09 ${from}), oklch(0.5 0.1 ${through}) 60%, oklch(0.7 0.11 ${to}))` }} />;
}
