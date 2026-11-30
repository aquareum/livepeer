"use client";

import { useSyncExternalStore } from "react";

import { dateTime } from "./format";

const never = () => () => {};

/**
 * A date and time where the reader is. A server doesn't know where that is, so what it sends says UTC, and the
 * browser puts its own in place as soon as it takes over.
 */
export function When({ at }: { at: string | null | undefined }) {
  const text = useSyncExternalStore(never, () => dateTime(at), () => dateTime(at, "UTC"));
  return at ? <time dateTime={at}>{text}</time> : <>{text}</>;
}
