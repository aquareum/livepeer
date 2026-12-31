"use client";

import type { AccountList, ConversationSummary, Generation, InstanceDescription, Me } from "@livepeer/api-client/types";
import { AppShell, BackdropProvider, ReadyNotice, ShotsProvider, SignInDoorProvider, listChats, mergeRecents, type LinkProps } from "@livepeer/user-app";
import { HouseBrandProvider } from "@livepeer/ui";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { createWorkspaceAction, switchAccountAction } from "@/lib/actions";
import { takeArrival, type Arrival } from "@/lib/arrival";
import { STUDIO_BRAND, STUDIO_STAGE, backdropOf } from "@/lib/brand";
import type { GatewayRoom } from "@/lib/gateway/room";
import { isOurs, signInOnHomeHref } from "@/lib/paths";

import { ConversationsProvider, useStarted } from "./conversations";
import { ArrivingMark } from "./gateway/arriving-mark";
import { GatewayProvider } from "./gateway/context";
import { GatewayPanel, type Ahead } from "./gateway/panel";
import { useTrouble } from "./gateway/trouble";
import { LiveChangesProvider } from "./live-changes";

const RECENTS = 12;
/** Addresses that only send people on. A link goes straight to where they lead, so the page is there one step sooner. */
const OPENS: Record<string, string> = { "/": "/studio", "/studio/create": "/studio/create/video" };
const AVAILABLE_ROUTES = ["/studio", "/studio/create", "/studio/characters", "/studio/library", "/studio/connect", "/developers"];

/** How something being made is getting on. An address and not a server action, so it can be asked from whichever page someone has moved on to. */
async function readGeneration(id: string): Promise<Generation | null> {
  const response = await fetch(`/studio/generations/${encodeURIComponent(id)}`, { redirect: "error" });
  if (!response.ok) throw new Error(`How it is getting on couldn't be read (${response.status})`);
  return (await response.json()) as Generation | null;
}

export interface ShellProps {
  instance: InstanceDescription;
  /** Where the pages that aren't Studio's are: the console and the API's. */
  instanceUrl: string;
  /** The gateways this browser knows, where people choose their own. Null where there is one instance. */
  room: GatewayRoom | null;
  /** The signed-in person, or null for a guest. */
  person: Pick<Me, "name" | "email" | "role"> | null;
  accounts: AccountList | null;
  recents: ConversationSummary[];
  /** Whose conversations kept on this device to list beside the instance's. Null for a guest. */
  deviceAccount: string | null;
  /** From the sidebar cookie, so the first paint matches how the person left it. */
  sidebarOpen: boolean;
  children: ReactNode;
}

export function Shell({ instance: { name, logo, surfaces, content, home, payments_mode, credits_per_usd = 100, own_brand = false, console_for_everyone: everyone = false }, instanceUrl, room, person, accounts, recents, deviceAccount, sidebarOpen, children }: ShellProps) {
  const pathname = usePathname();
  const { conversations, started } = useStarted();
  // Studio's own pages open in place. Any other page is the instance's, wherever that is.
  const Link = useMemo(
    () =>
      function StudioLink({ href, ...props }: LinkProps) {
        if (href === "/" || isOurs(href)) return <NextLink href={OPENS[href] ?? href} {...props} />;
        return <a href={new URL(href, instanceUrl).toString()} {...props} />;
      },
    [instanceUrl],
  );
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
  // Shared accounts are something customers buy into. Where the owner pays there are none.
  const shared = accounts?.workspaces_supported && payments_mode !== "owner" ? accounts : null;
  // For any gateway Studio is itself: its own marks and stage, in the light of whichever it is on.
  const [ahead, setAhead] = useState<Ahead | null>(null);
  const { trouble, suspect } = useTrouble(room !== null);
  const on = ahead?.gateway ?? room?.current ?? null;
  const gateway = useMemo(() => (on ? { name: on.name, color: on.color, trouble, suspect } : null), [on, trouble, suspect]);
  const backdrop = useMemo(
    () => (on ? { ...STUDIO_STAGE, tint: on.color } : backdropOf(home)),
    [home, on],
  );
  const [arrival, setArrival] = useState<Arrival | null>(null);
  const [landed, setLanded] = useState(false);
  const signedIn = person !== null;
  useEffect(() => {
    const from = takeArrival();
    if (!signedIn || from === null) return;
    setArrival(from);
    setLanded(from === "box");
  }, [signedIn]);
  const mayOpenConsole = everyone || (surfaces.console && person?.role === "operator");
  return (
    <SignInDoorProvider>
    <GatewayProvider value={gateway}>
    <ConversationsProvider value={conversations}>
    <LiveChangesProvider>
    <BackdropProvider value={backdrop}>
    <HouseBrandProvider value={room !== null || !own_brand}>
    <ShotsProvider read={readGeneration}>
    <AppShell
      brand={room ? STUDIO_BRAND : { name, symbol: logo.symbol ?? undefined, wordmark: logo.wordmark ?? undefined, tint: logo.tint }}
      product={own_brand && !room ? null : "Studio"}
      pathname={pathname}
      Link={Link}
      availableRoutes={AVAILABLE_ROUTES}
      features={{ app: true, characters: content.characters, connect: surfaces.mcp, developers: surfaces.api || surfaces.mcp, admin: everyone && person !== null, phones: surfaces.mobile }}
      money={{ ownerPays: payments_mode === "owner", creditsPerUsd: credits_per_usd, usageInAdmin: everyone }}
      account={person}
      switching={shared ? { accounts: shared, invitations: shared.invitations.map(({ id, workspace_name, invited_by_name }) => ({ id, workspace_name, invited_by_name, href: `/studio/join/${id}` })), switchAccount: switchAccountAction, createWorkspace: createWorkspaceAction } : null}
      consoleAvailable={mayOpenConsole}
      gateway={
        room && on
          ? {
              name: on.name,
              offline: trouble === "gone",
              arrived: landed,
              ahead: ahead && { credits: ahead.credits, money: { ownerPays: ahead.ownerPays, creditsPerUsd: ahead.creditsPerUsd, usageInAdmin: false } },
              panel: (menu) => <GatewayPanel room={room} offline={trouble === "gone"} consoleUrl={mayOpenConsole && signedIn ? new URL("/console", instanceUrl).toString() : null} onAhead={setAhead} {...menu} />,
            }
          : null
      }
      initialOpen={sidebarOpen}
      signOutAction="/studio/sign-out"
      signInHref={signInOnHomeHref(pathname)}
      recents={mergeRecents(recents, [...started, ...onDevice], RECENTS).map(({ id, title }) => ({ href: `/studio/chat/${id}`, title }))}
    >
      {children}
      <ReadyNotice />
      {arrival === "connect" && on && !landed ? <ArrivingMark gateway={on} onLanded={() => setLanded(true)} /> : null}
    </AppShell>
    </ShotsProvider>
    </HouseBrandProvider>
    </BackdropProvider>
    </LiveChangesProvider>
    </ConversationsProvider>
    </GatewayProvider>
    </SignInDoorProvider>
  );
}
