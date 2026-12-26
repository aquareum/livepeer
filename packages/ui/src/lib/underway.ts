"use client";

import { useSyncExternalStore } from "react";

/** The work this tab has asked for: how much is still going, and whether any has finished since someone last looked. */
export interface Underway {
  going: number;
  finished: boolean;
}

const NOTHING: Underway = { going: 0, finished: false };
let now = NOTHING;
const listeners = new Set<() => void>();

function change(next: Underway) {
  now = next;
  for (const listener of listeners) listener();
}

/**
 * Says that something was started. What it returns says that it ended, once, and whether it worked. It lives outside the
 * page that started it, so the navigation still knows after someone has moved on.
 */
export function startUnderway(): (worked: boolean) => void {
  let ended = false;
  change({ ...now, going: now.going + 1 });
  return (worked) => {
    if (ended) return;
    ended = true;
    change({ going: now.going - 1, finished: now.finished || worked });
  };
}

/** Someone has looked at where finished work is listed. */
export function seeUnderway(): void {
  if (now.finished) change({ ...now, finished: false });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const readUnderway = (): Underway => now;

export const useUnderway = (): Underway => useSyncExternalStore(subscribe, readUnderway, () => NOTHING);
