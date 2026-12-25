import type { Postcard } from "@/lib/album";

/** A picture, or where there is no file because the instance runs on sample data, the colours it gives in its place. */
export function Still({ id, title, made: { image, hues } }: Pick<Postcard, "id" | "title"> & { made: NonNullable<Postcard["made"]> }) {
  if (image) return <img className="still" src={`/pictures/${encodeURIComponent(id)}`} alt={title} loading="lazy" />;
  const [from = 200, through = 240, to = 40] = hues;
  return <div className="still" role="img" aria-label={`Sample picture: ${title}`} style={{ background: `linear-gradient(160deg, oklch(0.75 0.09 ${from}), oklch(0.5 0.1 ${through}) 60%, oklch(0.7 0.11 ${to}))` }} />;
}
