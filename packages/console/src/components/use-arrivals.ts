"use client";

import { useLayoutEffect, useState } from "react";

const KEY = "team-seen";
/** With more than this at once it is a list to read, not someone arriving. */
const FEW = 3;
const NOBODY: ReadonlySet<string> = new Set();

/** Who was here the last time this person looked, in this browser. Null the first time. */
function seenBy(me: string): string[] | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const mine = stored && typeof stored === "object" ? (stored as Record<string, unknown>)[me] : null;
    return Array.isArray(mine) ? mine.filter((id) => typeof id === "string") : null;
  } catch {
    return null;
  }
}

/** Someone on the list. Being given a role is arriving too, for someone who already used the instance; losing it isn't. */
export interface Listed {
  id: string;
  onTeam: boolean;
}

const inRole = (id: string) => `team:${id}`;

/** Who of these came since `me` last opened this list, to be greeted once. Nobody is new the first time. */
export function useArrivals(me: string, people: readonly Listed[]): ReadonlySet<string> {
  const [arrived, setArrived] = useState(NOBODY);
  // Before the first paint, so that nobody is shown as here and then arriving.
  useLayoutEffect(() => {
    const seen = seenBy(me);
    const fresh = seen ? people.filter(({ id, onTeam }) => !seen.includes(onTeam ? inRole(id) : id)).map(({ id }) => id) : [];
    if (fresh.length > 0 && fresh.length <= FEW) setArrived(new Set(fresh));
    try {
      localStorage.setItem(KEY, JSON.stringify({ [me]: people.flatMap(({ id, onTeam }) => (onTeam ? [id, inRole(id)] : [id])) }));
    } catch {
      // A browser that keeps nothing greets nobody.
    }
    // Only as the list opens: someone the reader adds or removes here is no surprise to them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return arrived;
}
