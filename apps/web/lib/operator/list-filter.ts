import { clockIn, hereZone, lastDays, momentIn } from "@livepeer/api-client";
import type { TimeChosen } from "@livepeer/console";

/** A list's address, taken apart. Anything in it that isn't a choice there is, is passed over. */
export type ListSearch = Readonly<Record<string, string | string[] | undefined>>;

/** The most of one thing an address can name. */
const NAMED_MAX = 50;

/** Everything an address gives one name, each once. */
export const allOf = (value: string | string[] | undefined): string[] => [...new Set((Array.isArray(value) ? value : [value]).filter((one): one is string => !!one))].slice(0, NAMED_MAX);

/** The one thing an address gives a name, or null. */
export const oneOf = (value: string | string[] | undefined): string | null => (Array.isArray(value) ? value[0] : value) || null;

/** How many of a list are shown at first, and how many more each time. */
export const LISTED = 50;

/** How many of a list its address asks for: at first `LISTED`, and in whole steps of it up to the most there can be. */
export function shownOf(value: string | string[] | undefined, most: number): number {
  const asked = Number(oneOf(value));
  return Number.isFinite(asked) ? Math.min(Math.max(Math.ceil(asked / LISTED), 1) * LISTED, most) : LISTED;
}

/** A day there is, as YYYY-MM-DD, or null. */
export function dayOf(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value) ? value : null;
}

export function whenOf({ when, from, to }: ListSearch): TimeChosen {
  if (when === "today" || when === "week" || when === "month") return when;
  const [first, last] = [dayOf(from), dayOf(to)];
  if (!first && !last) return "any";
  // Picked the wrong way round, they still say which days.
  return first && last && first > last ? { from: last, to: first } : { from: first, to: last };
}

/** The moments a choice of time runs from and up to, by the clock where the reader is. A last day is in it to its end. */
export function momentsOf(when: TimeChosen, zone = hereZone(), now = new Date()): { from?: string; until?: string } {
  if (when === "any") return {};
  if (typeof when === "string") {
    const first = lastDays(zone, { today: 1, week: 7, month: 30 }[when], now)[0] as Date;
    return { from: first.toISOString() };
  }
  const midnight = (day: string, later = 0) => {
    const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
    return momentIn(zone, { ...clockIn(zone, now), year, month: month - 1, day: date + later, hour: 0, minute: 0 }).toISOString();
  };
  return { ...(when.from ? { from: midnight(when.from) } : {}), ...(when.to ? { until: midnight(when.to, 1) } : {}) };
}
