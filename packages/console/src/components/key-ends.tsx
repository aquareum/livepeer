"use client";

import { useSyncExternalStore, type ReactNode } from "react";

import { keyEnding } from "./format";

const never = () => () => {};

/**
 * The day a key stops working. With `soon`, only what someone should know now: that it is a week away or less. How far
 * off it is depends on the reader's clock, so that is said once the browser takes over.
 */
export function KeyEnds({ at, soon = false, otherwise = null }: { at: string | null; soon?: boolean; /** With `soon`, what to say while it is further off. */ otherwise?: ReactNode }) {
  const ending = useSyncExternalStore(never, () => (soon ? keyEnding(at) : null), () => null);
  const day = useSyncExternalStore(never, () => date(at), () => date(at, "UTC"));
  if (soon) return ending ? <span className="text-caution">{ending}</span> : <>{otherwise}</>;
  return at ? <time dateTime={at}>{day}</time> : <>Never</>;
}

const date = (at: string | null, timeZone?: string): string => (at ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", ...(timeZone ? { timeZone } : {}) }).format(new Date(at)) : "");
