"use client";

import { ConsoleSection, ConsoleShell, JobsView, UsersView, type AdminNavItem, type ConsoleAccount, type ConsoleLinkProps, type ConsoleSectionProps, type JobsViewProps, type UsersViewProps } from "@livepeer/operator-console";
import type { OperatorRole } from "@livepeer/api-client";
import type { Brand } from "@livepeer/ui";
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";

import { createPersonInvitationAction, revokePersonInvitationAction } from "@/lib/operator/actions";

export function ConsoleLink({ href, ...props }: ConsoleLinkProps) {
  return <NextLink href={href} {...props} />;
}

export function Console({ brand, nav, elsewhere, marks, role, account, children }: { brand: Brand; nav: AdminNavItem[]; elsewhere: { href: string; label: string } | null; marks: Readonly<Record<string, string>>; role: OperatorRole | null; account: ConsoleAccount; children: ReactNode }) {
  return (
    <ConsoleShell brand={brand} pathname={usePathname()} Link={ConsoleLink} nav={nav} elsewhere={elsewhere} marks={marks} role={role} account={account} signOutAction="/auth/sign-out">
      {children}
    </ConsoleShell>
  );
}

/** An admin entry that holds several pages as tabs: the API view, or Settings. */
export function Section(props: Omit<ConsoleSectionProps, "pathname" | "Link">) {
  return <ConsoleSection {...props} pathname={usePathname()} Link={ConsoleLink} />;
}

/** The customers who sign up here, searched by changing the page's address, so a search can be kept, shared and come back to. */
export function ConsoleUsers({ invitations, ...props }: Omit<UsersViewProps, "Link" | "onSearch" | "searching" | "invitations"> & { invitations: Pick<UsersViewProps["invitations"], "invitations" | "signUp" | "origin"> }) {
  const router = useRouter();
  const [searching, start] = useTransition();
  const search = (query: string) => start(() => router.replace(query ? `/admin/customers?q=${encodeURIComponent(query)}` : "/admin/customers", { scroll: false }));
  return <UsersView {...props} invitations={{ ...invitations, create: createPersonInvitationAction, revoke: revokePersonInvitationAction }} Link={ConsoleLink} searching={searching} onSearch={search} />;
}

/** Everyone's jobs, searched the same way. */
export function ConsoleJobs(props: Omit<JobsViewProps, "Link" | "onSearch" | "searching">) {
  const router = useRouter();
  const [searching, start] = useTransition();
  const search = (query: string) => start(() => router.replace(`/admin/jobs?whose=everyone${query ? `&q=${encodeURIComponent(query)}` : ""}`, { scroll: false }));
  return <JobsView {...props} Link={ConsoleLink} searching={searching} onSearch={search} />;
}
