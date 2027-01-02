import { SIDEBAR_COOKIE, sidebarOpenFrom } from "@livepeer/ui";
import { CreditsProvider, DataSourceBadge } from "@livepeer/user-app";
import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { Shell } from "@/components/shell";
import { addresses } from "@/lib/addresses";
import { accounts, conversations, instance, onSampleData } from "@/lib/api";
import { gatewayRoom } from "@/lib/gateway/room";
import { deviceAccountOf, person, reading } from "@/lib/page";

const LISTED = 12;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const at = await addresses();
  const who = await person();
  const [about, list, recents] = await Promise.all([instance(), who ? reading(accounts()) : null, who ? reading(conversations()) : []]);
  return (
    // Keyed by account, so switching starts the balance again from the new account's.
    <CreditsProvider key={`${at.chosen ? at.instance : ""} ${list?.current ?? "guest"}`} initial={!who ? 0 : who.balance.withheld ? Infinity : who.balance.credits}>
      <Shell
        instance={about}
        instanceUrl={at.instance}
        room={await gatewayRoom(about)}
        person={who && { name: who.name, email: who.email, role: who.role }}
        accounts={list}
        recents={recents.slice(0, LISTED)}
        deviceAccount={who && (await deviceAccountOf(who))}
        sidebarOpen={sidebarOpenFrom((await cookies()).get(SIDEBAR_COOKIE)?.value)}
      >
        {children}
      </Shell>
      {process.env.NODE_ENV === "production" ? null : <DataSourceBadge sources={[{ name: "the instance", source: (await onSampleData()) ? "mock" : "live" }]} />}
    </CreditsProvider>
  );
}
