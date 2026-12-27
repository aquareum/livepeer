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

/** Whether the browser has taken over, and so whether where the reader is is known. */
const useHere = () => useSyncExternalStore(never, () => true, () => false);

/** The time of day where the reader is, for a list already divided into days. */
export function Clock({ at }: { at: string }) {
  const here = useHere();
  return <time dateTime={at}>{new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit", ...(here ? {} : { timeZone: "UTC" }) }).format(new Date(at))}</time>;
}

/** Names the day something happened on where the reader is: "Today", "Yesterday", then "Thursday, Dec 24". */
export function useDays(): (at: string) => string {
  const here = useHere();
  const name = new Intl.DateTimeFormat("en", { weekday: "long", month: "short", day: "numeric", ...(here ? {} : { timeZone: "UTC" }) });
  const today = name.format(new Date());
  const yesterday = name.format(new Date(Date.now() - 86_400_000));
  return (at) => {
    const day = name.format(new Date(at));
    return day === today ? "Today" : day === yesterday ? "Yesterday" : day;
  };
}

/** When something happened, as short as it can be said where the reader is: the time today, "Yesterday", then the date. */
export function Lately({ at }: { at: string }) {
  const day = useDays()(at);
  const here = useHere();
  if (day === "Today") return <Clock at={at} />;
  return <time dateTime={at}>{day === "Yesterday" ? day : new Intl.DateTimeFormat("en", { month: "short", day: "numeric", ...(here ? {} : { timeZone: "UTC" }) }).format(new Date(at))}</time>;
}
