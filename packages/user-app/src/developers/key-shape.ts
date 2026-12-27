/** How many cuts a key has. */
export const TEETH = 7;

/** When the first cut starts, how long after it the next does, and how long each takes, in milliseconds. */
const FIRST = 380;
const EACH = 130;
const TAKES = 210;
export const CUT_MS = FIRST + (TEETH - 1) * EACH + TAKES;

export const BLANK: readonly number[] = Array.from({ length: TEETH }, () => 0);

/**
 * How deep a key is cut, tooth by tooth, from 0 to 1. It comes from the start of the key that is always shown and from
 * nothing else, so that a key looks like itself wherever it is listed, and its picture says nothing its row doesn't.
 */
export function cutsOf(prefix: string): number[] {
  const shown = prefix.slice(prefix.indexOf("_") + 1);
  const from = [...shown, ...shown.slice(1), ...prefix];
  return Array.from({ length: TEETH }, (_, tooth) => 0.22 + ((((from[tooth]?.charCodeAt(0) ?? 0) * (7 + tooth * 3) + tooth * 13) % 8) / 8) * 0.78);
}

/** How far each tooth has got, from 0 to 1, this long after the cutting started. */
export const progressOf = (ms: number): number[] => Array.from({ length: TEETH }, (_, tooth) => Math.max(0, Math.min(1, (ms - FIRST - tooth * EACH) / TAKES)));

/** Where a tooth is on the picture, whose blade ends at `y`. */
export const toothAt = (tooth: number) => ({ x: 91 + tooth * 13.5, y: 57 });

/** The outline of the blade with these cuts. */
export function bladeOf(cuts: readonly number[]): string {
  const teeth = [...cuts.entries()].reverse().map(([tooth, depth]) => {
    const { x, y } = toothAt(tooth);
    return `L${x + 6.6} ${y}L${x + 2.6} ${(y - depth * 13.5).toFixed(2)}H${x - 2.6}L${x - 6.6} ${y}`;
  });
  return `M70 31H183L196 43L184 57H180${teeth.join("")}H70Z`;
}
