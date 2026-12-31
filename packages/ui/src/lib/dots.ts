/** The fine dots of something that isn't there yet, as on the website: squares of 2 pixels, 8 apart. */
export const DOT = 2;
export const PITCH = 8;

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The same number between 0 and 1 for the same place every time. */
export function scatter(column: number, row: number): number {
  const n = Math.sin(column * 12.9898 + row * 78.233) * 43758.5453;
  return n - Math.floor(n);
}
