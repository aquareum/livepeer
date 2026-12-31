export const DAY_MS = 86_400_000;

/** The last moment of a day where the reader is: a key that ends on a day works until that day is over. */
export function endOfDay(at: number): string {
  const day = new Date(at);
  day.setHours(23, 59, 59, 999);
  return day.toISOString();
}

/** A day as a date field holds it, where the reader is. */
export function dayValue(at: number): string {
  const day = new Date(at);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
}

/** The end of the day in a date field. Null until it holds one. */
export function endOfDayValue(value: string): string | null {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00`) : NaN;
  return Number.isNaN(at) ? null : endOfDay(at);
}

/** "Jan 30", with the year only when that day is too far off to be the next one of its name. */
export function shortDay(at: string, now: number | null = Date.now()): string {
  const near = now !== null && Math.abs(Date.parse(at) - now) < 300 * DAY_MS;
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", ...(near ? {} : { year: "numeric" }), ...(now === null ? { timeZone: "UTC" } : {}) }).format(new Date(at));
}

/** Said before a key is revoked, since it is what tells whether anything still depends on it. */
export const lastUsedWords = (at: string | null): string => (at ? `It was last used ${shortDay(at)}.` : "It has never been used.");

/** When a key ends, in words that go on from what it may use, and whether that is less than a week away. With no `now` it is only the day. */
export function endsWords(at: string, now: number | null): { words: string; soon: boolean } {
  if (now === null) return { words: `until ${shortDay(at, null)}`, soon: false };
  const left = Date.parse(at) - now;
  if (left <= 0) return { words: `ended ${shortDay(at, now)}`, soon: false };
  const days = Math.floor(left / DAY_MS);
  if (days >= 7) return { words: `until ${shortDay(at, now)}`, soon: false };
  return { words: days === 0 ? "less than a day left" : `${days} ${days === 1 ? "day" : "days"} left`, soon: true };
}
