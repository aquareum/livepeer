import { CreditsProvider, SIDEBAR_COOKIE, sidebarOpenFrom } from "@livepeer/user-app";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { DevRoleSwitch } from "@/components/dev-role-switch";
import { Shell } from "@/components/shell";
import { accounts, api } from "@/lib/api";
import { checkAccess } from "@/lib/auth/guard";
import { deviceAccount } from "@/lib/device-account";
import { getSession } from "@/lib/auth/session";
import { developerTabs } from "@/lib/developers";
import { isDev } from "@/lib/env";
import { brandOf, instance } from "@/lib/instance";
import { guestsMayLook, surfacePathServed } from "@/lib/surfaces";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const config = await instance();
  const { surfaces } = config;
  const session = await getSession();
  // The page the proxy passed down, so this applies the proxy's own two checks and a page is never protected by it alone.
  const pathname = (await headers()).get("x-pathname") || "/unknown";
  if (!surfacePathServed(pathname, surfaces)) notFound();
  // Guests can look around where the instance lets them; account pages need a session (lib/auth/guard.ts).
  if (!session && checkAccess(pathname, null, { guests: guestsMayLook(surfaces, config.auth?.signUp) }) !== "allow") redirect("/sign-in");
  const client = await api();
  const [credits, recents, list] = session
    ? await Promise.all([
        client.getCreditBalance().then((result) => result.data.credits),
        // Conversations belong to the user app: with no app there is nowhere to list them.
        surfaces.app ? client.listConversations().then((result) => result.data.slice(0, 12)) : [],
        accounts(),
      ])
    : [0, [], null];
  return (
    // Keyed by account, so switching starts the balance again from the new account's.
    <CreditsProvider key={list?.current ?? "guest"} initial={credits}>
      <Shell
        brand={brandOf(config)}
        appAvailable={surfaces.app}
        phonesAvailable={surfaces.mobile === true}
        characters={config.content?.characters ?? true}
        recents={recents}
        deviceAccount={session ? await deviceAccount() : null}
        account={session ? { name: session.name, email: session.email, role: session.role } : null}
        accounts={list?.workspaces_supported ? list : null}
        consoleAvailable={surfaces.console}
        developerTabs={developerTabs(surfaces)}
        sidebarOpen={sidebarOpenFrom((await cookies()).get(SIDEBAR_COOKIE)?.value)}
      >
        {children}
      </Shell>
      {isDev && session ? <DevRoleSwitch role={session.role} /> : null}
    </CreditsProvider>
  );
}
