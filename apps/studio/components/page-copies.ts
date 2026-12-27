"use client";

import { useEffect, useState } from "react";

/**
 * What has become of each copy of a page the browser keeps. A page opened again within a few minutes is the copy it
 * was read as, down to the same objects, so what it was read with stands for the copy. It is forgotten with it.
 */
const copies = new WeakMap<object, unknown>();

/** Notes what a page read is now, for the next time the same copy of the page is opened. */
export const noteCopy = <T extends object>(read: T, now: T): void => void copies.set(read, now);

/** What a page read, as it was last known, and whether this copy of the page has been on screen before and may be behind. */
export function useCopy<T extends object>(read: T): { latest: T; again: boolean } {
  const [found] = useState(() => ({ latest: (copies.get(read) as T | undefined) ?? read, again: copies.has(read) }));
  useEffect(() => {
    if (!copies.has(read)) copies.set(read, read);
  }, [read]);
  return found;
}
