"use client";

import { createContext, useContext, type ReactNode } from "react";

import { useAppAvailable } from "../shell/app-available";

/** Where a person's own account pages are: in Studio, in the console, or at the top on a developer portal, which has no Studio. */
export type AccountBase = "/studio/settings" | "/console/account" | "/settings";

const AccountBaseContext = createContext<AccountBase | null>(null);

/** Says a page is in a shell with an account of its own, so its tabs and links stay there. */
export function AccountBaseProvider({ base, children }: { base: AccountBase; children: ReactNode }) {
  return <AccountBaseContext.Provider value={base}>{children}</AccountBaseContext.Provider>;
}

export function useAccountBase(): AccountBase {
  const app = useAppAvailable();
  return useContext(AccountBaseContext) ?? (app ? "/studio/settings" : "/settings");
}

/** An account page's address in a shell. Pages and tabs name themselves by their address at the top. */
export const accountHref = (href: string, base: AccountBase): string => href.replace(/^\/settings(?=\/|$)/, base);
