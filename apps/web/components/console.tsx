"use client";

import { ConsoleShell, UsersView, type ConsoleAccount, type ConsoleLinkProps, type UsersViewProps } from "@livepeer/operator-console";
import type { OperatorRole } from "@livepeer/api-client";
import type { Brand } from "@livepeer/ui";
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";

import { createPersonInvitationAction, revokePersonInvitationAction } from "@/lib/operator/actions";

export function ConsoleLink({ href, ...props }: ConsoleLinkProps) {
  return <NextLink href={href} {...props} />;
}

export function Console({ brand, appAvailable, developersAvailable, marks, role, account, children }: { brand: Brand; appAvailable: boolean; developersAvailable: boolean; marks: Readonly<Record<string, string>>; role: OperatorRole; account: ConsoleAccount; children: ReactNode }) {
  return (
    <ConsoleShell brand={brand} pathname={usePathname()} Link={ConsoleLink} appAvailable={appAvailable} developersAvailable={developersAvailable} marks={marks} role={role} account={account} signOutAction="/auth/sign-out">
      {children}
    </ConsoleShell>
  );
}

/** The Users list, searched by changing the page's address, so a search can be kept, shared and come back to. */
export function ConsoleUsers({ invitations, ...props }: Omit<UsersViewProps, "Link" | "onSearch" | "searching" | "invitations"> & { invitations: Pick<UsersViewProps["invitations"], "invitations" | "signUp" | "origin"> }) {
  const router = useRouter();
  const [searching, start] = useTransition();
  const search = (query: string) => start(() => router.replace(query ? `/operator/users?q=${encodeURIComponent(query)}` : "/operator/users", { scroll: false }));
  return <UsersView {...props} invitations={{ ...invitations, create: createPersonInvitationAction, revoke: revokePersonInvitationAction }} Link={ConsoleLink} searching={searching} onSearch={search} />;
}
