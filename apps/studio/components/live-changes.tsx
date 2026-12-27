"use client";

import type { LiveDestination, LiveDestinationInput, LiveLook } from "@livepeer/api-client/types";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { addLiveDestinationAction, removeLiveDestinationAction, saveLiveLookAction } from "@/lib/actions";

/** What was saved and removed in Live since its page was read, so it is still so after another tab or page has been open. */
function useChanges() {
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

const LiveChangesContext = createContext<ReturnType<typeof useChanges> | null>(null);

/** In the shell, which outlasts every page and starts again when the account changes. */
export function LiveChangesProvider({ children }: { children: ReactNode }) {
  return <LiveChangesContext.Provider value={useChanges()}>{children}</LiveChangesContext.Provider>;
}

export function useLiveChanges() {
  const changes = useContext(LiveChangesContext);
  if (!changes) throw new Error("useLiveChanges must be used inside the shell");
  return changes;
}
