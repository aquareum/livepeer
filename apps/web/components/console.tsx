"use client";

import { ActivityView, ConsoleShell, type ConsoleChatProps, JobsView, UsersView, WorkspacesView, type WorkspacesViewProps, type ActivityViewProps, type AdminNavItem, type ConsoleAccount, type ConsoleAlert, type ConsoleLinkProps, type JobsViewProps, type UsersViewProps } from "@livepeer/console";
import type { OperatorRole, SpendStanding } from "@livepeer/api-client";
import { GenerationTile, downloadName } from "@livepeer/user-app";
import type { Brand } from "@livepeer/ui";
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useOptimistic, useTransition, type ReactNode } from "react";

import { askChatAction, declineChatChangeAction, deleteChatAction, sendChatChangeAction } from "@/lib/console-chat/actions";
import { activityHref, jobHref, jobsHref } from "@/lib/operator/list-href";
import { approveProposalAction, closeFindingAction, createCompanyWorkspaceAction, createPersonInvitationAction, makeChatChangeAction, revokePersonInvitationAction } from "@/lib/operator/actions";
import { sayZone } from "@/lib/zone-cookie";

export function ConsoleLink({ href, scroll = true, ...props }: ConsoleLinkProps) {
  // Studio is another app, so its pages are opened and not fetched into this one.
  if (href === "/" || href.startsWith("/studio")) return <a href={href} {...props} />;
  return <NextLink href={href} scroll={scroll} {...props} />;
}

async function readBalance(address: string): Promise<SpendStanding> {
  // Signed out in the meantime, this is sent to the sign-in page, which the next page opened will be too.
  const response = await fetch(address, { redirect: "error" });
  if (!response.ok) throw new Error(`What is left couldn't be read (${response.status})`);
  return (await response.json()) as SpendStanding;
}

async function readNotices(): Promise<ConsoleAlert[]> {
  const response = await fetch("/console/alerts/open", { redirect: "error" });
  if (!response.ok) throw new Error(`Alerts couldn't be read (${response.status})`);
  return (await response.json()) as ConsoleAlert[];
}

const CHAT = "/console/chat";

/** Reads are asked for on their own address: an action would wait its turn behind whatever else the page is doing. */
async function readChat<T>(address: string): Promise<T> {
  const response = await fetch(address, { redirect: "error" });
  if (!response.ok) throw new Error(`The chat couldn't be read (${response.status})`);
  return (await response.json()) as T;
}

const NOTICES = { read: readNotices, answers: { close: closeFindingAction, approve: approveProposalAction } };

export function Console({ brand, nav, elsewhere, back, marks, balanceAt, role, account, chat, library, sidebarOpen, children }: { brand: Brand; nav: AdminNavItem[]; elsewhere: { href: string; label: string } | null; /** In the desktop app, which has no address bar or tabs to go back with. */ back: boolean; marks: Readonly<Record<string, string>>; /** Where what is left is read. Null for someone who can't open Funding. */ balanceAt: string | null; role: OperatorRole | null; account: ConsoleAccount; /** Whether they have the chat. */ chat: boolean; /** Where what is made in it is kept. Null with no Studio. */ library: string | null; /** From the sidebar cookie, so the first paint matches how the person left it. */ sidebarOpen: boolean; children: ReactNode }) {
  const read = useMemo(() => (balanceAt ? () => readBalance(balanceAt) : null), [balanceAt]);
  const router = useRouter();
  const talk = useMemo<ConsoleChatProps | null>(
    () =>
      chat
        ? {
            // An answer can hold a time of day, and this is the first the server may hear of where the reader is.
            ask: (...said) => {
              sayZone(document, Intl.DateTimeFormat().resolvedOptions().timeZone, undefined);
              return askChatAction(...said);
            },
            remove: deleteChatAction,
            read: (id) => readChat(`${CHAT}/read?id=${encodeURIComponent(id)}`),
            recent: () => readChat(`${CHAT}/week`),
            earlier: () => readChat(`${CHAT}/earlier`),
            href: CHAT,
            go: (href) => router.push(href),
            jobHref,
            tile: (generation) => <GenerationTile generation={generation} />,
            library,
            file: (generation) => {
              const href = generation.video ?? generation.image;
              return href ? { href, name: downloadName({ words: generation.request.prompt, video: generation.video !== null }) } : null;
            },
            change: { make: makeChatChangeAction, decline: declineChatChangeAction, send: sendChatChangeAction },
          }
        : null,
    [chat, library, router],
  );
  return (
    <ConsoleShell brand={brand} pathname={usePathname()} Link={ConsoleLink} nav={nav} elsewhere={elsewhere} back={back} marks={marks} readBalance={read} notices={role ? NOTICES : null} role={role} account={account} signOutAction="/auth/sign-out" chat={talk} initialOpen={sidebarOpen}>
      {children}
    </ConsoleShell>
  );
}

/** A list searched by changing the page's address, so a search can be kept, shared and come back to. */
function useSearched(path: string): { searching: boolean; onSearch: (query: string) => void } {
  const router = useRouter();
  const [searching, start] = useTransition();
  return { searching, onSearch: (query) => start(() => router.replace(query ? `${path}?q=${encodeURIComponent(query)}` : path, { scroll: false })) };
}

/** The links that let new people in, which a page reads and the actions change. */
type Invitations = { invitations: Pick<UsersViewProps["invitations"], "invitations" | "signUp" | "origin"> };
const INVITING = { create: createPersonInvitationAction, revoke: revokePersonInvitationAction };

/** The customers who sign up here. */
export function ConsoleUsers({ invitations, ...props }: Omit<UsersViewProps, "Link" | "onSearch" | "searching" | "invitations"> & Invitations) {
  return <UsersView {...props} {...useSearched("/console/customers")} invitations={{ ...invitations, ...INVITING }} Link={ConsoleLink} />;
}

/** Every workspace: the company's own, and everyone else's. */
export function ConsoleWorkspaces(props: Omit<WorkspacesViewProps, "Link" | "onSearch" | "searching" | "create" | "open">) {
  const router = useRouter();
  return <WorkspacesView {...props} {...useSearched("/console/workspaces")} create={createCompanyWorkspaceAction} open={(id) => router.push(`/console/workspaces/${encodeURIComponent(id)}`)} Link={ConsoleLink} />;
}

/** Where a list is narrowed and added to: what is chosen shows at once, and the list follows. `more` is how many to show next, when there are more. */
function useNarrowed<T>(filter: T, more: number | null, hrefOf: (filter: T, show?: number) => string) {
  const router = useRouter();
  const [waiting, start] = useTransition();
  const [adding, add] = useTransition();
  const [chosen, choose] = useOptimistic(filter);
  const onFilter = (next: T) =>
    start(() => {
      choose(next);
      router.replace(hrefOf(next), { scroll: false });
    });
  const onMore = more === null ? null : () => add(() => router.replace(hrefOf(filter, more), { scroll: false }));
  return { filter: chosen, waiting, onFilter, adding, onMore };
}

/** What the hook above gives a view. */
type Narrowed = "onFilter" | "waiting" | "onMore" | "adding";

/** Everyone's jobs. */
export function ConsoleJobs({ filter, more, ...props }: Omit<JobsViewProps, "Link" | Narrowed> & { more: number | null }) {
  return <JobsView {...props} {...useNarrowed(filter, more, jobsHref)} Link={ConsoleLink} />;
}

/** The record of changes. */
export function ConsoleActivity({ filter, more, ...props }: Omit<ActivityViewProps, "Link" | Narrowed> & { more: number | null }) {
  return <ActivityView {...props} {...useNarrowed(filter, more, activityHref)} Link={ConsoleLink} />;
}
