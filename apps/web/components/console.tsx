"use client";

import { ConsoleShell, UsersView, type ConsoleAccount, type ConsoleLinkProps, type UsersViewProps } from "@livepeer/operator-console";
import type { OperatorRole } from "@livepeer/api-client";
import type { Brand } from "@livepeer/ui";
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";

export function ConsoleLink({ href, ...props }: ConsoleLinkProps) {
  return <NextLink href={href} {...props} />;
}

export function Console({ brand, appAvailable, marks, role, account, children }: { brand: Brand; appAvailable: boolean; marks: Readonly<Record<string, string>>; role: OperatorRole; account: ConsoleAccount; children: ReactNode }) {
  return (
    <ConsoleShell brand={brand} pathname={usePathname()} Link={ConsoleLink} appAvailable={appAvailable} marks={marks} role={role} account={account} signOutAction="/auth/sign-out">
      {children}
    </ConsoleShell>
  );
}

/** The Users list, searched by changing the page's address, so a search can be kept, shared and come back to. */
export function ConsoleUsers(props: Omit<UsersViewProps, "Link" | "onSearch" | "searching">) {
  const router = useRouter();
  const [searching, start] = useTransition();
  const search = (query: string) => start(() => router.replace(query ? `/operator/users?q=${encodeURIComponent(query)}` : "/operator/users", { scroll: false }));
  return <UsersView {...props} Link={ConsoleLink} searching={searching} onSearch={search} />;
}
