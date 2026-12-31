"use client";

import type { CSSProperties } from "react";

import { cn } from "../lib/cn";
import { keepSignLit } from "../lib/sign-lit";

/** Letters five squares tall. The square is the wordmark's own, so both are one kind of type and sharp on every screen; one row fewer lets the wordmark lead. */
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
/** The plate reaches 2px past the wordmark above and below, so the two read as one line. */
const LEFT = 5;
const TOP = 3;
const HEIGHT = 5 * SQUARE + TOP * 2;

/** Round the plate, half a pixel in, so a line one pixel wide lies on it exactly. */
const edgeOf = (width: number) =>
  `M2.5 .5H${width - 2.5}V2.5H${width - 0.5}V${HEIGHT - 2.5}H${width - 2.5}V${HEIGHT - 0.5}H2.5V${HEIGHT - 2.5}H.5V2.5H2.5Z`;

/** A name as the squares it is lit in, from left to right and top to bottom. */
function squaresOf(name: string): boolean[][] {
  const columns: boolean[][] = [];
  for (const letter of name.toUpperCase()) {
    const rows = LETTERS[letter] ?? [];
    if (columns.length > 0) columns.push([]);
    const width = Math.max(...rows.map((row) => row.length));
    for (let column = 0; column < width; column++) columns.push(rows.map((row) => row[column] === "#"));
  }
  return columns;
}

/**
 * The light on the plate's edge, and its fainter reflection across from it: stretches of one path round it, each longer
 * than the last and laid over each other, so it is brightest in its middle and fades evenly both ways. `at` is where
 * that middle rests, in hundredths of the way round from the top left corner.
 */
const lightAt = (at: number, reach: number, strength: number) =>
  Array.from({ length: reach / 4 }, (_, index) => ({ at, length: (index + 1) * 4, strength }));
const SHINE = [...lightAt(5, 40, 0.13), ...lightAt(55, 28, 0.05)];

const box = (x: number, y: number, width: number, height: number) => `M${x} ${y}h${width}v${height}h-${width}z`;

/**
 * The product's name beside the Livepeer wordmark, as a small lit sign: letters that glow, and the light they throw on
 * the plate behind them. Its corners are cut by one square, as the creature's head is. Brand expression, not a control:
 * it lives inside the wordmark's link. Its colour, its glow, how it is switched on and what it does while that link is
 * pointed at are in tokens.css under `.brand-badge`.
 */
export function BrandBadge({ label, className }: { label: "Studio" | "Console"; className?: string }) {
  const columns = squaresOf(label);
  const width = LEFT * 2 + columns.length * SQUARE;
  return (
    <svg role="img" aria-label={label} width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} fill="currentColor" shapeRendering="crispEdges" className={cn("brand-badge", className)} onAnimationEnd={(event) => event.animationName === "brand-badge-shine" && keepSignLit()}>
      <path className="brand-badge-plate" d={box(SQUARE, 0, width - SQUARE * 2, HEIGHT) + box(0, SQUARE, SQUARE, HEIGHT - SQUARE * 2) + box(width - SQUARE, SQUARE, SQUARE, HEIGHT - SQUARE * 2)} />
      <g className="brand-badge-edge">
        <path d={edgeOf(width)} opacity={0.22} />
        {SHINE.map(({ at, length, strength }) => (
          <path
            key={`${at}-${length}`}
            d={edgeOf(width)}
            pathLength={100}
            strokeDasharray={`${length} ${100 - length}`}
            opacity={strength}
            className="brand-badge-shine"
            style={{ "--rest": `${length / 2 - at}px`, "--round": `${length / 2 - at - 100}px` } as CSSProperties}
          />
        ))}
      </g>
      <g className="brand-badge-name">
        {columns.map((rows, column) => (
          <path key={column} d={rows.map((lit, row) => (lit ? box(LEFT + column * SQUARE, TOP + row * SQUARE, SQUARE, SQUARE) : "")).join("")} className="brand-badge-column" style={{ "--d": `${column * 22}ms` } as CSSProperties} />
        ))}
      </g>
    </svg>
  );
}
