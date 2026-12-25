"use client";

import type { LiveDestination, LiveLook, Offering } from "@livepeer/api-client/types";
import { LiveScreen, StudioHeader } from "@livepeer/user-app";
import { useRouter } from "next/navigation";

import {
  addLiveDestinationAction,
  getLiveHealthAction,
  removeLiveDestinationAction,
  saveLiveLookAction,
  startLiveSessionAction,
  stopLiveSessionAction,
  updateLiveSessionAction,
} from "@/lib/actions";

export function Live({ offerings, looks, destinations, characters }: { offerings: Offering[]; looks: LiveLook[]; destinations: LiveDestination[]; characters: boolean }) {
  const router = useRouter();
  return (
    <LiveScreen
      header={<StudioHeader current="live" characters={characters} onChange={(tab) => router.push(`/studio/create/${tab}`)} />}
      offerings={offerings}
      initialLooks={looks}
      initialDestinations={destinations}
      saveLook={saveLiveLookAction}
      addDestination={addLiveDestinationAction}
      removeDestination={removeLiveDestinationAction}
      start={startLiveSessionAction}
      update={updateLiveSessionAction}
      stop={stopLiveSessionAction}
      getHealth={getLiveHealthAction}
    />
  );
}
