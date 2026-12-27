"use client";

import { ActivityView, ConsoleShell, JobsView, UsersView, type ActivityViewProps, type AdminNavItem, type ConsoleAccount, type ConsoleAlert, type ConsoleLinkProps, type JobsViewProps, type UsersViewProps } from "@livepeer/console";
import type { OperatorRole, SpendStanding } from "@livepeer/api-client";
import type { Brand } from "@livepeer/ui";
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useOptimistic, useTransition, type ReactNode } from "react";

import { activityHref, jobsHref } from "@/lib/operator/list-href";
import { approveProposalAction, closeFindingAction, createPersonInvitationAction, revokePersonInvitationAction } from "@/lib/operator/actions";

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

const NOTICES = { read: readNotices, answers: { close: closeFindingAction, approve: approveProposalAction } };

export function Console({ brand, nav, elsewhere, marks, balanceAt, role, account, children }: { brand: Brand; nav: AdminNavItem[]; elsewhere: { href: string; label: string } | null; marks: Readonly<Record<string, string>>; /** Where what is left is read. Null for someone who can't open Funding. */ balanceAt: string | null; role: OperatorRole | null; account: ConsoleAccount; children: ReactNode }) {
  const read = useMemo(() => (balanceAt ? () => readBalance(balanceAt) : null), [balanceAt]);
  return (
    <ConsoleShell brand={brand} pathname={usePathname()} Link={ConsoleLink} nav={nav} elsewhere={elsewhere} marks={marks} readBalance={read} notices={role ? NOTICES : null} role={role} account={account} signOutAction="/auth/sign-out">
      {children}
    </ConsoleShell>
  );
}

/** The customers who sign up here, searched by changing the page's address, so a search can be kept, shared and come back to. */
export function ConsoleUsers({ invitations, ...props }: Omit<UsersViewProps, "Link" | "onSearch" | "searching" | "invitations"> & { invitations: Pick<UsersViewProps["invitations"], "invitations" | "signUp" | "origin"> }) {
  const router = useRouter();
  const [searching, start] = useTransition();
  const search = (query: string) => start(() => router.replace(query ? `/console/customers?q=${encodeURIComponent(query)}` : "/console/customers", { scroll: false }));
  return <UsersView {...props} invitations={{ ...invitations, create: createPersonInvitationAction, revoke: revokePersonInvitationAction }} Link={ConsoleLink} searching={searching} onSearch={search} />;
}

/** Where a list is narrowed: what is chosen shows at once, and the list follows. */
function useNarrowed<T>(filter: T, hrefOf: (filter: T) => string) {
  const router = useRouter();
  const [waiting, start] = useTransition();
  const [chosen, choose] = useOptimistic(filter);
  const onFilter = (next: T) =>
    start(() => {
      choose(next);
      router.replace(hrefOf(next), { scroll: false });
    });
  return { filter: chosen, waiting, onFilter };
}

/** Everyone's jobs. */
export function ConsoleJobs({ filter, ...props }: Omit<JobsViewProps, "Link" | "onFilter" | "waiting">) {
  return <JobsView {...props} {...useNarrowed(filter, jobsHref)} Link={ConsoleLink} />;
}

/** The record of changes. */
export function ConsoleActivity({ filter, ...props }: Omit<ActivityViewProps, "Link" | "onFilter" | "waiting">) {
  return <ActivityView {...props} {...useNarrowed(filter, activityHref)} Link={ConsoleLink} />;
}
