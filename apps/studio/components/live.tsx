"use client";

import type { LiveDestination, LiveDestinationInput, LiveLook, Offering } from "@livepeer/api-client/types";
import { LiveScreen } from "@livepeer/user-app";
import { use, useMemo, useState, type ReactNode } from "react";

import {
  addLiveDestinationAction,
  getLiveHealthAction,
  removeLiveDestinationAction,
  saveLiveLookAction,
  startLiveSessionAction,
  stopLiveSessionAction,
  updateLiveSessionAction,
} from "@/lib/actions";

export interface LiveReads {
  offerings: Offering[];
  looks: LiveLook[];
  destinations: LiveDestination[];
}

/** What was saved and removed in Live since its page was read, so it is still so after another tab has been open. */
export function useLiveChanges() {
  const [looks, setLooks] = useState<ReadonlyArray<LiveLook>>([]);
  const [destinations, setDestinations] = useState<ReadonlyArray<LiveDestination>>([]);
  const [removed, setRemoved] = useState<ReadonlyArray<string>>([]);
  const actions = useMemo(
    () => ({
      saveLook: async (input: { name: string; prompt: string }) => {
        const saved = await saveLiveLookAction(input);
        setLooks((all) => [...all, saved]);
        return saved;
      },
      addDestination: async (input: LiveDestinationInput) => {
        const added = await addLiveDestinationAction(input);
        setDestinations((all) => [...all, added]);
        return added;
      },
      removeDestination: async (id: string) => {
        const gone = await removeLiveDestinationAction(id);
        if (gone) setRemoved((all) => [...all, id]);
        return gone;
      },
    }),
    [],
  );
  return { looks, destinations, removed, actions };
}

/** What was read, with what has been added since. The page may have been read again after that. */
const withAdded = <T extends { id: string }>(read: ReadonlyArray<T>, added: ReadonlyArray<T>): T[] => [...read, ...added.filter(({ id }) => !read.some((entry) => entry.id === id))];

export function Live({ header, reads, changes }: { header: ReactNode; reads: Promise<LiveReads>; changes: ReturnType<typeof useLiveChanges> }) {
  const { offerings, looks, destinations } = use(reads);
  return (
    <LiveScreen
      header={header}
      offerings={offerings}
      initialLooks={withAdded(looks, changes.looks)}
      initialDestinations={withAdded(destinations, changes.destinations).filter(({ id }) => !changes.removed.includes(id))}
      {...changes.actions}
      start={startLiveSessionAction}
      update={updateLiveSessionAction}
      stop={stopLiveSessionAction}
      getHealth={getLiveHealthAction}
    />
  );
}
