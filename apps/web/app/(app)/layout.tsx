import { spendable } from "@livepeer/api-client/workspaces";
import { adminOpenToAll, hasOwnBrand, modeOf } from "@livepeer/config";
import { SIDEBAR_COOKIE, sidebarOpenFrom } from "@livepeer/ui";
import { CreditsProvider } from "@livepeer/user-app";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AdminFrame } from "@/components/admin-frame";
import { Shell } from "@/components/shell";
import { accounts, api } from "@/lib/api";
import { checkAccess } from "@/lib/auth/guard";
import { deviceAccount } from "@/lib/device-account";
import { getSession } from "@/lib/auth/session";
import { brandOf, instance } from "@/lib/instance";
import { moneyShown } from "@/lib/money";
import { developerConsole, guestsMayLook, surfacePathServed } from "@/lib/surfaces";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const config = await instance();
  const { surfaces } = config;
  const session = await getSession();
  // The page the proxy passed down, so this applies the proxy's own two checks and a page is never protected by it alone.
  const pathname = (await headers()).get("x-pathname") || "/unknown";
  if (!surfacePathServed(pathname, surfaces)) notFound();
  // Guests can look around where the instance lets them; account pages need a session (lib/auth/guard.ts).
  if (!session && checkAccess(pathname, null, { guests: guestsMayLook(surfaces, config.auth?.signUp) }) !== "allow") redirect("/sign-in");
  // With no app, what is left of it is a workspace's invitation, which the admin's shell holds where the admin is theirs.
  if (session && !surfaces.app && adminOpenToAll(config)) return <AdminFrame>{children}</AdminFrame>;
  const client = await api();
  const [credits, recents, list] = session
    ? await Promise.all([
        client.getCreditBalance().then((result) => spendable(result.data)),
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
        // Shared accounts are something customers buy into. Where the owner pays there are none.
        accounts={list?.workspaces_supported && modeOf(config) === "merchant" ? list : null}
        consoleAvailable={surfaces.console}
        connect={surfaces.mcp}
        developers={developerConsole(surfaces)}
        admin={adminOpenToAll(config)}
        studioBadge={surfaces.app && !hasOwnBrand(config)}
        money={moneyShown(config)}
        sidebarOpen={sidebarOpenFrom((await cookies()).get(SIDEBAR_COOKIE)?.value)}
      >
        {children}
      </Shell>
    </CreditsProvider>
  );
}
