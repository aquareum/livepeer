import type { CSSProperties } from "react";

import { cn } from "../lib/cn";

type Box = readonly [x: number, y: number, width: number, height: number];

/** The wordmark's own hand: capitals 12px tall, every stroke 2px, on whole pixels so they are sharp on every screen. */
const LETTERS: Record<string, readonly Box[]> = {
  C: [[0, 0, 8, 2], [0, 2, 2, 8], [0, 10, 8, 2]],
  D: [[0, 0, 7, 2], [0, 2, 2, 8], [6, 1, 2, 10], [0, 10, 7, 2]],
  E: [[0, 0, 9, 2], [0, 2, 2, 8], [2, 5, 6, 2], [0, 10, 9, 2]],
  I: [[0, 0, 2, 12]],
  L: [[0, 0, 2, 10], [0, 10, 8, 2]],
  N: [[0, 0, 2, 12], [2, 2, 2, 2], [3, 4, 2, 2], [4, 6, 2, 2], [5, 8, 2, 2], [7, 0, 2, 12]],
  O: [[0, 0, 8, 2], [0, 2, 2, 8], [6, 2, 2, 8], [0, 10, 8, 2]],
  S: [[0, 0, 8, 2], [0, 2, 2, 3], [0, 5, 8, 2], [6, 7, 2, 3], [0, 10, 8, 2]],
  T: [[0, 0, 8, 2], [3, 2, 2, 10]],
  U: [[0, 0, 2, 12], [6, 0, 2, 12], [2, 10, 4, 2]],
};
const HEIGHT = 12;
/** One square: the space between letters, and the width of each step the light takes. */
const SQUARE = 2;

function wordOf(name: string): { boxes: Box[]; width: number } {
  const boxes: Box[] = [];
  let width = 0;
  for (const letter of name.toUpperCase()) {
    const start = width === 0 ? 0 : width + SQUARE;
    for (const [x, y, w, h] of LETTERS[letter] ?? []) {
      boxes.push([start + x, y, w, h]);
      width = Math.max(width, start + x + w);
    }
  }
  return { boxes, width };
}

/** What the word fills between `left` and one square to its right. */
function columnAt(boxes: Box[], left: number): string {
  return boxes
    .map(([x, y, w, h]) => {
      const from = Math.max(x, left);
      const to = Math.min(x + w, left + SQUARE);
      return to > from ? `M${from} ${y}h${to - from}v${h}h${from - to}z` : "";
    })
    .join("");
}

/**
 * The product's name after the Livepeer wordmark, as the second half of one line of type: the same letters at the same
 * size, in grey, so Livepeer is read first. Brand expression, not a control: it lives inside the wordmark's link. Its
 * colours, and the light that runs through it while that link is pointed at, are in tokens.css under `.brand-product`.
 */
export function BrandProduct({ label, className }: { label: "Studio" | "Console"; className?: string }) {
  const { boxes, width } = wordOf(label);
  return (
    <svg
      role="img"
      aria-label={label}
      width={width}
      height={HEIGHT}
      viewBox={`0 0 ${width} ${HEIGHT}`}
      shapeRendering="crispEdges"
      className={cn("brand-product", className)}
    >
      {Array.from({ length: Math.ceil(width / SQUARE) }, (_, column) => (
        <path key={column} d={columnAt(boxes, column * SQUARE)} style={{ "--d": `${column * 20}ms` } as CSSProperties} />
      ))}
    </svg>
  );
}
