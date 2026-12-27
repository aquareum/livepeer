import type { MoneyRange } from "./operator/types";

/** The time zone the program runs in. */
export const hereZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Whether a time zone is one there is. What a browser sends is only text. */
export function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export interface Clock {
  year: number;
  /** From 0, as `Date` has it. */
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/** What a clock on the wall of a time zone says at a moment. */
export function clockIn(zone: string, at: Date): Clock {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(at);
  const of = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return { year: of("year"), month: of("month") - 1, day: of("day"), hour: of("hour"), minute: of("minute") };
}

const asIfUtc = ({ year, month, day, hour, minute }: Clock) => Date.UTC(year, month, day, hour, minute);

/** The moment a clock in a time zone says this. A day or month past the end of its own runs into the next, as with `Date`. */
export function momentIn(zone: string, clock: Clock): Date {
  const wanted = asIfUtc(clock);
  const offAt = (time: number) => asIfUtc(clockIn(zone, new Date(time))) - Math.floor(time / 60_000) * 60_000;
  // How far the zone is from UTC is only known at a moment, and the first guess can be on the other side of a change.
  const guess = wanted - offAt(wanted);
  return new Date(wanted - offAt(guess));
}

/** The date in a time zone, as YYYY-MM-DD. */
export function dateIn(zone: string, at: Date): string {
  const { year, month, day } = clockIn(zone, at);
  return [year, String(month + 1).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
}

/** The midnight each of the last so many days began at, today's last. */
export function lastDays(zone: string, days: number, now: Date): Date[] {
  const today = { ...clockIn(zone, now), hour: 0, minute: 0 };
  return Array.from({ length: days }, (_, index) => momentIn(zone, { ...today, day: today.day - (days - 1 - index) }));
}

/** When each step of a range begins: the hours of today, the last 7 or 30 days, or the last 12 months. */
export function stepsOf(range: MoneyRange, zone = hereZone(), now = new Date()): Date[] {
  if (range === "week") return lastDays(zone, 7, now);
  if (range === "month") return lastDays(zone, 30, now);
  const today = { ...clockIn(zone, now), hour: 0, minute: 0 };
  return range === "today"
    ? Array.from({ length: 24 }, (_, hour) => momentIn(zone, { ...today, hour }))
    : Array.from({ length: 12 }, (_, index) => momentIn(zone, { ...today, day: 1, month: today.month - 11 + index }));
}

/** The same moment one range earlier, by the clock and not by hours, so that a day is a day when the clocks change. */
export function rangeBefore(range: MoneyRange, zone: string, at: Date): Date {
  const clock = clockIn(zone, at);
  return momentIn(zone, range === "year" ? { ...clock, year: clock.year - 1 } : { ...clock, day: clock.day - { today: 1, week: 7, month: 30 }[range] });
}
