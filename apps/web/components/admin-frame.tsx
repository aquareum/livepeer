import { consoleListsWorkspaces } from "@/lib/workspaces";
import { spendable } from "@livepeer/api-client/workspaces";
import { NewPhoneNotice, PausedChange, UpdateActionsProvider } from "@livepeer/console";
import { adminOpenToAll } from "@livepeer/config";
import { SIDEBAR_COOKIE, sidebarOpenFrom } from "@livepeer/ui";
import { AccountBaseProvider, ApiViewProvider, CreditsProvider } from "@livepeer/user-app";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { Console, ConsoleLink } from "@/components/console";
import { AppScreens } from "@/components/app-frame";
import { adminNav } from "@/lib/admin-nav";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { api, currentAccount } from "@/lib/api";
import { getSession } from "@/lib/auth/session";
import { desktopWindow } from "@/lib/env";
import { brandOf, instance } from "@/lib/instance";
import { moneyShown } from "@/lib/money";
import { operatorDevices } from "@/lib/operator-devices";
import { askToConfirmAction, askToSetUpPasskeyAction, cancelUpdateAction, confirmChangeAction, countUpdateStopsAction, dismissNewPhonesAction, dropPausedChangeAction, finishPausedChangeAction, installUpdateAction, setUpPasskeyAction } from "@/lib/operator/actions";
import { pendingChange } from "@/lib/operator/change";
import { operatorRoleOf } from "@/lib/operator/client";
import { firstOwnerOpen } from "@/lib/operators/first-owner";
import { SETUP_PATH } from "@/lib/operators/links";
import { developerConsole } from "@/lib/surfaces";

/**
 * The admin's shell, around every page in it and, on an instance with no app, around a workspace's invitation
 * too. It decides again who may be here, so nothing is protected by the proxy alone.
 */
export async function AdminFrame({ children }: { children: ReactNode }) {
  const config = await instance();
  const { surfaces } = config;
  if (!surfaces.console) notFound();
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/console");
  const role = await operatorRoleOf(session);
  if (!role) {
    // Unless nobody runs the instance yet, and whoever is signed in may become its owner.
    if (await firstOwnerOpen()) redirect(SETUP_PATH);
    // To a customer the admin doesn't exist. Where the owner pays, everyone who signs in has some of it.
    if (!adminOpenToAll(config)) notFound();
  }
  // New phones are announced to each person who runs the instance until they close the notice. After that
  // System carries a dot until they open it, where the phone is listed and tagged as new.
  const { announced, marked } = role ? await operatorDevices().newPhones(session.userId) : { announced: [], marked: [] };
  const marks: Record<string, string> = {};
  if (marked.length > 0) marks[ADMIN_PATHS.system] = marked.length === 1 ? "a phone was added in the last two days" : `${marked.length} phones were added in the last two days`;
  const [credits, account] = await Promise.all([(await api()).getCreditBalance().then((result) => spendable(result.data), () => 0), currentAccount()]);
  const elsewhere = surfaces.app ? { href: "/studio", label: "Back to Studio" } : !adminOpenToAll(config) && developerConsole(surfaces) ? { href: "/developers", label: "What people see" } : null;
  const nav = adminNav(config, role !== null, consoleListsWorkspaces(config));
  return (
    <CreditsProvider key={account?.id ?? session.userId} initial={credits}>
      <AccountBaseProvider base="/console/account">
      <ApiViewProvider base="/console">
      <AppScreens brand={brandOf(config)} account={account} app={surfaces.app} phones={surfaces.mobile === true} money={moneyShown(config)}>
        <UpdateActionsProvider actions={{ install: installUpdateAction, cancel: cancelUpdateAction, making: countUpdateStopsAction }}>
        <Console brand={brandOf(config)} nav={nav} elsewhere={elsewhere} back={desktopWindow() !== null} marks={marks} balanceAt={role && nav.some(({ page }) => page === "funding") ? `${ADMIN_PATHS.funding}/left` : null} role={role} chat={role !== null} library={surfaces.app ? "/studio/library" : null} account={{ name: session.name, email: session.email }} sidebarOpen={sidebarOpenFrom((await cookies()).get(SIDEBAR_COOKIE)?.value)}>
          {role ? (
            // Nothing here says how old the sign-in is. A change asked for with one too old is kept while whoever
            // asked confirms it is them, here or at the sign-in page, and finished here (`lib/operator/change.ts`).
            <PausedChange pending={await pendingChange(session)} finish={finishPausedChangeAction} drop={dropPausedChangeAction} confirming={{ ask: askToConfirmAction, answer: confirmChangeAction }} setUp={{ ask: askToSetUpPasskeyAction, answer: setUpPasskeyAction }}>
              <NewPhoneNotice phones={announced} dismiss={dismissNewPhonesAction.bind(null, announced.map((phone) => phone.id))} Link={ConsoleLink} />
              {children}
            </PausedChange>
          ) : children}
        </Console>
        </UpdateActionsProvider>
      </AppScreens>
      </ApiViewProvider>
      </AccountBaseProvider>
    </CreditsProvider>
  );
}
