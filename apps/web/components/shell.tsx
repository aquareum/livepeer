"use client";

import type { Accounts, ConversationSummary } from "@livepeer/api-client";
import type { Brand } from "@livepeer/ui";
import { AppShell, HouseBrandProvider, listChats, mergeRecents, type Account, type LinkProps, type MoneyShown } from "@livepeer/user-app";
import { GeistPixelSquare } from "geist/font/pixel/square";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { createWorkspaceAction, switchAccountAction } from "@/lib/actions";

const RECENTS = 12;
const AVAILABLE_ROUTES = ["/studio", "/studio/create", "/studio/characters", "/studio/library", "/studio/connect", "/developers", "/console"];

function Link({ href, ...props }: LinkProps) {
  // Studio is another app, so its pages are opened and not fetched into this one.
  if (href === "/" || href.startsWith("/studio")) return <a href={href} {...props} />;
  return <NextLink href={href} {...props} />;
}

export function Shell({
  brand,
  appAvailable,
  phonesAvailable,
  characters,
  recents,
  deviceAccount,
  account,
  accounts,
  consoleAvailable,
  connect,
  developers,
  admin,
  studioBadge,
  money,
  sidebarOpen,
  children,
}: {
  brand: Brand;
  /** Whether the instance has the user app. Without it the shell holds the API view and nothing of the app's. */
  appAvailable: boolean;
  /** Whether the instance serves the app on phones, which is when Settings lists the phones signed in. */
  phonesAvailable: boolean;
  characters: boolean;
  recents: ConversationSummary[];
  /** Whose conversations kept on this device to list beside the instance's. Null for a guest. */
  deviceAccount: string | null;
  account: Account | null;
  /** The accounts the person can work in; null for a guest or where the provider has no workspaces. */
  accounts: Accounts | null;
  consoleAvailable: boolean;
  /** Whether agents can connect, which follows its MCP switch. */
  connect: boolean;
  /** Whether it serves the API view, which follows its API and MCP switches. */
  developers: boolean;
  /** Whether the admin is for everyone who signs in, which has the API view there and not in the sidebar. */
  admin: boolean;
  /** Whether Studio says its name beside the logo, which it does until the instance has a brand of its own. */
  studioBadge: boolean;
  money: MoneyShown;
  /** From the sidebar cookie, so the first paint matches how the person left it. */
  sidebarOpen: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  // The instance lists what it still has; this device keeps the rest, so both are listed.
  const [onDevice, setOnDevice] = useState<ConversationSummary[]>([]);
  useEffect(() => {
    if (!deviceAccount) return;
    let current = true;
    void listChats(deviceAccount).then((found) => current && setOnDevice(found));
    return () => {
      current = false;
    };
  }, [deviceAccount, pathname]);
  return (
    <HouseBrandProvider value={studioBadge}>
      <div className={`contents ${GeistPixelSquare.variable}`}>
        <AppShell
          brand={brand}
          badge={studioBadge ? "Studio" : null}
          pathname={pathname}
          Link={Link}
          availableRoutes={AVAILABLE_ROUTES}
          features={{ app: appAvailable, characters, connect, developers, admin: admin && account !== null, phones: phonesAvailable }}
          money={money}
          account={account}
          switching={accounts ? { accounts, invitations: accounts.invitations.map(({ id, workspace_name, invited_by_name, token }) => ({ id, workspace_name, invited_by_name, href: `/join/${token}` })), switchAccount: switchAccountAction, createWorkspace: createWorkspaceAction } : null}
          consoleAvailable={admin || (consoleAvailable && account?.role === "operator")}
          initialOpen={sidebarOpen}
          signOutAction="/auth/sign-out"
          signInHref="/sign-in"
          recents={mergeRecents(recents, onDevice, RECENTS).map(({ id, title }) => ({ href: `/studio/chat/${id}`, title }))}
        >
          {children}
        </AppShell>
      </div>
    </HouseBrandProvider>
  );
}
