import type { LiveDestination, LiveLook } from "@livepeer/api-client";
import { DataSourceBadge } from "@livepeer/user-app";
import type { Metadata } from "next";

import { Live } from "@/components/live";
import { api } from "@/lib/api";
import { getSession } from "@/lib/auth/session";
import { liveOfferings } from "@/lib/catalogue";
import { isDev } from "@/lib/env";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Live" };

export default async function LivePage() {
  const client = await api();
  const signedIn = (await getSession()) !== null;
  const { content } = await instance();
  // Saved looks and destinations belong to an account; a guest starts with none.
  const [offerings, looks, destinations] = await Promise.all([
    client.listOfferings(),
    signedIn ? client.listLiveLooks() : Promise.resolve({ data: [] as LiveLook[], source: "mock" as const }),
    signedIn ? client.listLiveDestinations() : Promise.resolve({ data: [] as LiveDestination[], source: "mock" as const }),
  ]);
  const sessions = await liveOfferings(offerings.data);
  return (
    <>
      <Live offerings={sessions} looks={looks.data} destinations={destinations.data} characters={content?.characters ?? true} />
      {isDev ? (
        <DataSourceBadge
          sources={[
            { name: "listOfferings", source: offerings.source },
            { name: "listLiveLooks", source: looks.source },
            { name: "startLiveSession", source: "mock" },
          ]}
        />
      ) : null}
    </>
  );
}
