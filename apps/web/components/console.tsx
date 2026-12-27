"use client";

import { ActivityView, ConsoleShell, JobsView, UsersView, type ActivityFilter, type ActivityViewProps, type AdminNavItem, type ConsoleAccount, type ConsoleAlert, type ConsoleLinkProps, type JobsViewProps, type UsersViewProps } from "@livepeer/console";
import type { OperatorRole, SpendStanding } from "@livepeer/api-client";
import type { Brand } from "@livepeer/ui";
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useOptimistic, useTransition, type ReactNode } from "react";

import { activityHref } from "@/lib/operator/activity-href";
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

/** Everyone's jobs, searched the same way. */
export function ConsoleJobs(props: Omit<JobsViewProps, "Link" | "onSearch" | "searching">) {
  const router = useRouter();
  const [searching, start] = useTransition();
  const search = (query: string) => start(() => router.replace(query ? `/console/jobs?q=${encodeURIComponent(query)}` : "/console/jobs", { scroll: false }));
  return <JobsView {...props} Link={ConsoleLink} searching={searching} onSearch={search} />;
}

/** The record of changes, narrowed the same way. What is chosen shows at once, and the list follows. */
export function ConsoleActivity({ filter, ...props }: Omit<ActivityViewProps, "Link" | "onFilter" | "waiting">) {
  const router = useRouter();
  const [waiting, start] = useTransition();
  const [chosen, choose] = useOptimistic(filter);
  const narrow = (next: ActivityFilter) =>
    start(() => {
      choose(next);
      router.replace(activityHref(next), { scroll: false });
    });
  return <ActivityView {...props} filter={chosen} Link={ConsoleLink} waiting={waiting} onFilter={narrow} />;
}
