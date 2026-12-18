"use client";

import { createContext, useContext, type ReactNode } from "react";

/** Where a person's own account pages are: at the top, which Studio's shell holds, or in the console. */
export type AccountBase = "/settings" | "/console/account";

const AccountBaseContext = createContext<AccountBase>("/settings");

/** Says which of the two shells a page is in, so its tabs and links stay there. */
export function AccountBaseProvider({ base, children }: { base: AccountBase; children: ReactNode }) {
  return <AccountBaseContext.Provider value={base}>{children}</AccountBaseContext.Provider>;
}

export function useAccountBase(): AccountBase {
  return useContext(AccountBaseContext);
}

/** An account page's address in a shell, from its address at the top. */
export const accountHref = (href: string, base: AccountBase): string => href.replace(/^\/settings(?=\/|$)/, base);
