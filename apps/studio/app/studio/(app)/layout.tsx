import { CreditsProvider, DataSourceBadge, SIDEBAR_COOKIE, sidebarOpenFrom } from "@livepeer/user-app";
import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { Shell } from "@/components/shell";
import { addresses } from "@/lib/addresses";
import { accounts, conversations, instance, onSampleData } from "@/lib/api";
import { deviceAccountOf, person, reading } from "@/lib/page";

const LISTED = 12;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const who = await person();
  const [about, list, recents] = await Promise.all([instance(), who ? reading(accounts()) : null, who ? reading(conversations()) : []]);
  return (
    // Keyed by account, so switching starts the balance again from the new account's.
    <CreditsProvider key={list?.current ?? "guest"} initial={who?.balance.credits ?? 0}>
      <Shell
        instance={about}
        instanceUrl={(await addresses()).instance}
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
