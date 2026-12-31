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
    <svg role="img" aria-label={label} width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} fill="currentColor" shapeRendering="crispEdges" className={cn("brand-badge", className)} onAnimationEnd={(event) => event.target === event.currentTarget && keepSignLit()}>
      <path className="brand-badge-plate" d={box(SQUARE, 0, width - SQUARE * 2, HEIGHT) + box(0, SQUARE, SQUARE, HEIGHT - SQUARE * 2) + box(width - SQUARE, SQUARE, SQUARE, HEIGHT - SQUARE * 2)} />
      <g className="brand-badge-name">
        {columns.map((rows, column) => (
          <path key={column} d={rows.map((lit, row) => (lit ? box(LEFT + column * SQUARE, TOP + row * SQUARE, SQUARE, SQUARE) : "")).join("")} className="brand-badge-column" style={{ "--d": `${column * 22}ms` } as CSSProperties} />
        ))}
      </g>
    </svg>
  );
}
