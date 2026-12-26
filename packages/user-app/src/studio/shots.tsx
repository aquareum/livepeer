"use client";

import type { Generation, MediaKind } from "@livepeer/api-client/types";
import { seeUnderway, startUnderway } from "@livepeer/ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useCredits } from "../shell/credits";

/** How often one is asked about while Create is open, and while the person is on another page. */
const POLL_MS = 700;
const POLL_AWAY_MS = 3000;
/** How many times in a row one can't be read before it is let go. Each wait is twice the one before, so this is minutes. */
const MISSES = 8;

export const isOpen = ({ state }: Generation): boolean => state === "queued" || state === "running";

export interface Shots {
  /** What this visit has asked for, the newest first. */
  shots: ReadonlyArray<Generation>;
  /** The last to finish while Create wasn't open on its kind, until it is. */
  ready: Generation | null;
  /** Takes in new ones, or ones found under way, and follows each until it is over. */
  follow: (generations: ReadonlyArray<Generation>) => void;
  /** Takes a newer reading of one. */
  update: (generation: Generation) => void;
  forget: (id: string) => void;
  /** Says that Create is open, and on what. What it returns says that it no longer is. */
  watch: (kind: MediaKind) => () => void;
  /** Whether one has been seen finished, and that one now has. */
  hasSeen: (id: string) => boolean;
  see: (id: string) => void;
  /** True once in a visit: for the first shot, which gets the whole room. */
  takeTheRoom: () => boolean;
}

const ShotsContext = createContext<Shots | null>(null);

/**
 * Keeps what was asked for in Create across Studio's pages, so that someone can leave while it is made. `read` has to be
 * an address and not a server action, which belongs to the page it was called from.
 */
export function ShotsProvider({ read, children }: { read: (id: string) => Promise<Generation | null>; children: ReactNode }) {
  const { add } = useCredits();
  const [shots, setShots] = useState<ReadonlyArray<Generation>>([]);
  const [ready, setReady] = useState<Generation | null>(null);
  const held = useRef(new Map<string, Generation>());
  const watching = useRef<MediaKind | null>(null);
  const seen = useRef(new Set<string>());
  const roomTaken = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  const update = useCallback(
    (next: Generation) => {
      const before = held.current.get(next.id);
      if (!before) return;
      // One that ended costing less than was quoted gives the rest back.
      if (!before.credits_final && next.credits_final) add(Math.max(0, before.credits_charged - next.credits_charged));
      held.current.set(next.id, next);
      setShots((all) => all.map((entry) => (entry.id === next.id ? next : entry)));
    },
    [add],
  );

  const forget = useCallback((id: string) => {
    held.current.delete(id);
    setShots((all) => all.filter((entry) => entry.id !== id));
  }, []);

  const track = useCallback(
    async (id: string) => {
      const ended = startUnderway();
      let misses = 0;
      for (;;) {
        const now = held.current.get(id);
        if (!mounted.current || !now || !isOpen(now)) {
          ended(now?.state === "succeeded");
          if (now?.state === "succeeded" && watching.current === now.request.kind) seeUnderway();
          else if (now?.state === "succeeded" && mounted.current) setReady(now);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, (watching.current !== null ? POLL_MS : POLL_AWAY_MS) * 2 ** misses));
        // One that can't be read now is asked about again. It goes on being made either way, and is in the library when it is.
        const next = await read(id).catch(() => undefined);
        misses = next === undefined ? misses + 1 : 0;
        if (next === null || misses === MISSES) forget(id);
        else if (next && held.current.has(id) && isOpen(held.current.get(id) ?? next)) update(next);
      }
    },
    [read, update, forget],
  );

  const follow = useCallback(
    (generations: ReadonlyArray<Generation>) => {
      const fresh = generations.filter(({ id }) => !held.current.has(id));
      if (fresh.length === 0) return;
      for (const generation of fresh) held.current.set(generation.id, generation);
      setShots((all) => [...fresh, ...all]);
      for (const { id } of fresh) void track(id);
    },
    [track],
  );

  const waiting = useRef(ready);
  waiting.current = ready;
  const watch = useCallback((kind: MediaKind) => {
    watching.current = kind;
    // Something of another kind is still to be looked at, so it goes on saying so.
    if (!waiting.current || waiting.current.request.kind === kind) {
      setReady(null);
      seeUnderway();
    }
    return () => {
      if (watching.current === kind) watching.current = null;
    };
  }, []);

  const hasSeen = useCallback((id: string) => seen.current.has(id), []);
  const see = useCallback((id: string) => void seen.current.add(id), []);

  const takeTheRoom = useCallback(() => {
    const first = !roomTaken.current;
    roomTaken.current = true;
    return first;
  }, []);

  const value = useMemo(() => ({ shots, ready, follow, update, forget, watch, hasSeen, see, takeTheRoom }), [shots, ready, follow, update, forget, watch, hasSeen, see, takeTheRoom]);
  return <ShotsContext.Provider value={value}>{children}</ShotsContext.Provider>;
}

export function useShots(): Shots {
  const value = useContext(ShotsContext);
  if (!value) throw new Error("useShots must be used inside ShotsProvider");
  return value;
}
