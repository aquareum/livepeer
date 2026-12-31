import type { CSSProperties } from "react";

import { cn } from "../lib/cn";

/** Letters six squares tall. A square is 1.5px: smaller than the wordmark beside it, which is the name to read first, and whole dots on a sharp screen. */
const LETTERS: Record<string, readonly string[]> = {
  C: ["####", "#", "#", "#", "#", "####"],
  D: ["###", "#  #", "#  #", "#  #", "#  #", "###"],
  E: ["####", "#", "###", "#", "#", "####"],
  I: ["#", "#", "#", "#", "#", "#"],
  L: ["#", "#", "#", "#", "#", "####"],
  N: ["#  #", "## #", "## #", "# ##", "# ##", "#  #"],
  O: ["####", "#  #", "#  #", "#  #", "#  #", "####"],
  S: ["####", "#", "####", "   #", "   #", "####"],
  T: ["#####", "  #", "  #", "  #", "  #", "  #"],
  U: ["#  #", "#  #", "#  #", "#  #", "#  #", "####"],
};
const SQUARE = 1.5;
const HEIGHT = 18;
const LEFT = 6;
const TOP = 4.5;
/** The outline, as thick as the letters. */
const LINE = 1.5;

/** The bright line along the middle of a stroke, where the gas in a tube is lit. One dot on a sharp screen. */
const CORE = 0.5;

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
 * The product's name beside the Livepeer wordmark: a small neon sign in the wordmark's own squares, with a corner
 * missing at each end of its outline. Brand expression, not a control: it lives inside the wordmark's link. Its colour,
 * its glow, how it is switched on and what it does while that link is pointed at are in tokens.css under `.brand-badge`.
 */
export function BrandBadge({ label, className }: { label: "Studio" | "Console"; className?: string }) {
  const columns = squaresOf(label);
  const width = LEFT * 2 + columns.length * SQUARE;
  const [right, foot] = [width - LINE, HEIGHT - LINE];
  const at = (column: number, row: number) => [LEFT + column * SQUARE, TOP + row * SQUARE] as const;
  const inset = (SQUARE - CORE) / 2;
  const core = columns
    .flatMap((rows, column) =>
      rows.map((lit, row) => {
        if (!lit) return "";
        const [x, y] = at(column, row).map((edge) => edge + inset) as [number, number];
        const lights = (across: number, down: number) => columns[column + across]?.[row + down] ?? false;
        // It runs on into the next square, so that a stroke has one line in it and not a row of dots: along, down, and over a corner.
        const along = lights(1, 0) && !(lights(0, -1) && lights(1, -1));
        const corner = (way: 1 | -1) => (lights(way, 1) && !lights(way, 0) && !lights(0, 1) ? `M${x} ${y}h${CORE}l${way * SQUARE} ${SQUARE}v${CORE}h-${CORE}l${-way * SQUARE} -${SQUARE}z` : "");
        return box(x, y, along ? SQUARE + CORE : CORE, CORE) + (lights(0, 1) ? box(x, y, CORE, SQUARE + CORE) : "") + corner(1) + corner(-1);
      }),
    )
    .join("");
  return (
    <svg role="img" aria-label={label} width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} fill="currentColor" className={cn("brand-badge", className)}>
      <path className="brand-badge-line" d={`M${LINE} 0H${right}V${LINE}H${LINE}zM${LINE} ${foot}H${right}V${HEIGHT}H${LINE}zM0 ${LINE}H${LINE}V${foot}H0zM${right} ${LINE}H${width}V${foot}H${right}z`} />
      <g className="brand-badge-name">
        {columns.map((rows, column) => (
          <path key={column} d={rows.map((lit, row) => (lit ? box(...at(column, row), SQUARE, SQUARE) : "")).join("")} className="brand-badge-column" style={{ "--d": `${column * 22}ms` } as CSSProperties} />
        ))}
      </g>
      <path className="brand-badge-core" d={core} />
    </svg>
  );
}
