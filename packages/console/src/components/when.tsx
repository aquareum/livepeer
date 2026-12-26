"use client";

import { useSyncExternalStore } from "react";

import { ago, dateTime, expiring, wait } from "./format";

const never = () => () => {};

const everySecond = (changed: () => void) => {
  const timer = setInterval(changed, 1000);
  return () => clearInterval(timer);
};

/** How long ago something began, counting. A server's clock isn't the reader's, so nothing is said until the browser takes over. */
export function Waited({ since }: { since: string }) {
  const text = useSyncExternalStore(everySecond, () => wait(Math.max(0, Date.now() - Date.parse(since))), () => "");
  return <>{text}</>;
}

const everyMinute = (changed: () => void) => {
  const timer = setInterval(changed, 60_000);
  return () => clearInterval(timer);
};

/** How long ago something happened, "2d ago", kept current. Nothing is said until the browser takes over, as with `Waited`. */
export function Ago({ at }: { at: string }) {
  const text = useSyncExternalStore(everyMinute, () => ago(at), () => "");
  return <>{text}</>;
}

/** How long until something ends, "Expires in 2 days", kept current. Nothing is said until the browser takes over, as with `Waited`. */
export function Expiring({ at }: { at: string }) {
  const text = useSyncExternalStore(everyMinute, () => expiring(at), () => "");
  return <>{text}</>;
}

/**
 * A date and time where the reader is. A server doesn't know where that is, so what it sends says UTC, and the
 * browser puts its own in place as soon as it takes over.
 */
export function When({ at }: { at: string | null | undefined }) {
  const text = useSyncExternalStore(never, () => dateTime(at), () => dateTime(at, "UTC"));
  return at ? <time dateTime={at}>{text}</time> : <>{text}</>;
}
