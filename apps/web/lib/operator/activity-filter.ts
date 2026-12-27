import { clockIn, hereZone, lastDays, momentIn } from "@livepeer/api-client";
import type { ActivityFilter, ActivityKind, ActivityWhen } from "@livepeer/console";

import { ACTIVITY_KINDS_READ } from "./activity-words";

/** The page's address, taken apart. Anything in it that isn't a choice there is, is passed over. */
export type ActivitySearch = Readonly<Record<string, string | string[] | undefined>>;

const all = (value: string | string[] | undefined): string[] => [...new Set((Array.isArray(value) ? value : [value]).filter((one): one is string => !!one))];
const KINDS: ReadonlySet<string> = new Set(ACTIVITY_KINDS_READ);
/** The most people one address can name. */
const PEOPLE_MAX = 50;

/** A day there is, as YYYY-MM-DD, or null. */
export function dayOf(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value) ? value : null;
}

function whenOf({ when, from, to }: ActivitySearch): ActivityWhen {
  if (when === "today" || when === "week" || when === "month") return when;
  const [first, last] = [dayOf(from), dayOf(to)];
  if (!first && !last) return "any";
  // Picked the wrong way round, they still say which days.
  return first && last && first > last ? { from: last, to: first } : { from: first, to: last };
}

export function readActivitySearch(search: ActivitySearch): ActivityFilter & { before: string | null } {
  return {
    kinds: all(search.kind).filter((kind): kind is ActivityKind => KINDS.has(kind)),
    people: all(search.person).slice(0, PEOPLE_MAX),
    when: whenOf(search),
    before: typeof search.before === "string" && search.before ? search.before : null,
  };
}

/** The moments a choice of time runs from and up to, by the clock where the reader is. A last day is in it to its end. */
export function momentsOf(when: ActivityWhen, zone = hereZone(), now = new Date()): { from?: string; until?: string } {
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
