"use client";

import type { LiveDestination, LiveLook, Offering } from "@livepeer/api-client/types";
import { LiveScreen } from "@livepeer/user-app";
import { use, type ReactNode } from "react";

import {
  getLiveHealthAction,
  startLiveSessionAction,
  stopLiveSessionAction,
  updateLiveSessionAction,
} from "@/lib/actions";

import { useLiveChanges } from "./live-changes";

export interface LiveReads {
  offerings: Offering[];
  looks: LiveLook[];
  destinations: LiveDestination[];
}

/** What was read, with what has been added since. The page may have been read again after that. */
const withAdded = <T extends { id: string }>(read: ReadonlyArray<T>, added: ReadonlyArray<T>): T[] => [...read, ...added.filter(({ id }) => !read.some((entry) => entry.id === id))];

export function Live({ header, reads }: { header: ReactNode; reads: Promise<LiveReads> }) {
  const changes = useLiveChanges();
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
