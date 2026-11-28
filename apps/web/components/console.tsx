"use client";

import { ConsoleShell, type ConsoleAccount, type ConsoleLinkProps } from "@livepeer/operator-console";
import type { OperatorRole } from "@livepeer/api-client";
import type { Brand } from "@livepeer/ui";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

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
