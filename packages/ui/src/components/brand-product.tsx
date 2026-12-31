"use client";

import { useId, type CSSProperties } from "react";

import { cn } from "../lib/cn";

/** Letters five squares tall. The square is the wordmark's own, so both are one kind of type and sharp on every screen. */
const LETTERS: Record<string, readonly string[]> = {
  C: ["###", "#", "#", "#", "###"],
  D: ["##", "# #", "# #", "# #", "##"],
  E: ["###", "#", "##", "#", "###"],
  I: ["#", "#", "#", "#", "#"],
  L: ["#", "#", "#", "#", "###"],
  N: ["#  #", "## #", "# ##", "#  #", "#  #"],
  O: ["###", "# #", "# #", "# #", "###"],
  S: ["###", "#", "###", "  #", "###"],
  T: ["###", " #", " #", " #", " #"],
  U: ["# #", "# #", "# #", "# #", "###"],
};
const SQUARE = 2;
const HEIGHT = 18;
/** From the edge to the letters, at the sides and above and below. */
const SIDE = 6;
const TOP = (HEIGHT - 5 * SQUARE) / 2;

/** The light that goes round the edge, in lengths laid over one another from the same end, so that it fades behind. In hundredths of the way round. */
const TAIL = [26, 21, 16, 11, 6, 3];

/** The name as one path of squares, and where it ends. */
function lettersOf(name: string): { d: string; end: number } {
  let d = "";
  let x = SIDE;
  for (const letter of name.toUpperCase()) {
    const rows = LETTERS[letter] ?? [];
    rows.forEach((row, y) => {
      for (const [column, mark] of [...row].entries()) if (mark === "#") d += `M${x + column * SQUARE} ${TOP + y * SQUARE}h${SQUARE}v${SQUARE}h-${SQUARE}z`;
    });
    x += (Math.max(...rows.map((row) => row.length)) + 1) * SQUARE;
  }
  return { d, end: x - SQUARE };
}

/** A line one pixel wide, its corners stepped as the creature's head is. */
const edgeOf = (w: number, h: number) =>
  `M2 0H${w - 2}V1H2zM2 ${h - 1}H${w - 2}V${h}H2zM0 2H1V${h - 2}H0zM${w - 1} 2H${w}V${h - 2}H${w - 1}z` +
  [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]].map(([x, y]) => `M${x} ${y}h1v1h-1z`).join("");

/**
 * The product's name beside the Livepeer wordmark: light letters inside a thin green edge that glows a little. The
 * letters are a step smaller than the wordmark's, so Livepeer is read first. Brand expression, not a control: it lives
 * inside the wordmark's link. Its colours, and the light that goes round the edge while that link is pointed at, are in
 * tokens.css under `.brand-product`.
 */
export function BrandProduct({ label, className }: { label: "Studio" | "Console"; className?: string }) {
  const edge = useId();
  const { d, end } = lettersOf(label);
  const width = end + SIDE;
  return (
    <svg role="img" aria-label={label} width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} className={cn("brand-product", className)}>
      <linearGradient id={edge} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="var(--edge-from)" />
        <stop offset="0.5" stopColor="var(--edge)" />
        <stop offset="1" stopColor="var(--edge-to)" />
      </linearGradient>
      <path d={edgeOf(width, HEIGHT)} fill={`url(#${edge})`} shapeRendering="crispEdges" />
      <g className="brand-product-light">
        {TAIL.map((length) => (
          <path key={length} pathLength={100} d={`M2 .5H${width - 2}L${width - 0.5} 2V${HEIGHT - 2}L${width - 2} ${HEIGHT - 0.5}H2L.5 ${HEIGHT - 2}V2z`} style={{ "--length": length } as CSSProperties} />
        ))}
      </g>
      <path d={d} fill="var(--letters)" shapeRendering="crispEdges" />
    </svg>
  );
}
