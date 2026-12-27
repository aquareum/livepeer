/** How many places a line is drawn through, whatever it has to show, so that one can turn into another. */
const PLACES = 240;

/**
 * A line through every value, read at evenly spaced places. It is smooth, and never goes past the values on either side
 * of it, so it can't show more than there was or a loss that didn't happen (Fritsch and Carlson's monotone cubic).
 */
export function flowing(values: ReadonlyArray<number>): number[] {
  const last = values.length - 1;
  const at = (index: number) => values[Math.min(last, Math.max(0, index))] ?? 0;
  const rise = (index: number) => at(index + 1) - at(index);
  const slope = (index: number) => {
    const before = rise(index - 1);
    const after = rise(index);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  return Array.from({ length: PLACES + 1 }, (_, place) => {
    const along = (place / PLACES) * Math.max(0, last);
    const from = Math.min(Math.floor(along), Math.max(0, last - 1));
    const t = along - from;
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * at(from) + (t3 - 2 * t2 + t) * slope(from) + (3 * t2 - 2 * t3) * at(from + 1) + (t3 - t2) * slope(from + 1);
  });
}
