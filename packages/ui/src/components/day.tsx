"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};
const MINUTE_MS = 60_000;

/**
 * The day something happened, said inside a sentence: "just now", "today", "yesterday", then "Dec 4". A server
 * doesn't know where the reader is, so what it sends is the date in UTC until the browser takes over.
 */
export function Day({ at }: { at: string }) {
  const here = useSyncExternalStore(never, () => true, () => false);
  return <time dateTime={at}>{dayOf(at, here ? new Date() : null)}</time>;
}

export function dayOf(at: string, now: Date | null): string {
  const then = new Date(at);
  const named = (date: Date, year = false) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), ...(now ? {} : { timeZone: "UTC" }) }).format(date);
  if (!now) return named(then);
  const since = now.getTime() - then.getTime();
  if (since < MINUTE_MS && since > -MINUTE_MS) return "just now";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (then.toDateString() === now.toDateString()) return "today";
  if (then.toDateString() === yesterday.toDateString()) return "yesterday";
  return named(then, then.getFullYear() !== now.getFullYear());
}
