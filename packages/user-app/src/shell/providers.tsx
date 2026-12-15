"use client";

import type { AccountSummary } from "@livepeer/api-client";
import { BrandProvider, type Brand } from "@livepeer/ui";
import type { ComponentType, ReactNode } from "react";

import { AccountProvider } from "./account";
import { AppAvailableProvider, PhonesAvailableProvider } from "./app-available";
import { LinkProvider, type LinkProps } from "./link";
import { MoneyProvider, type MoneyShown } from "./money";

export interface AppProvidersProps {
  brand: Brand;
  Link: ComponentType<LinkProps>;
  /** The account the person is working in; null for a guest. */
  account: AccountSummary | null;
  app: boolean;
  phones: boolean;
  money: MoneyShown;
  children: ReactNode;
}

/** What every screen in this package reads from the shell around it, whichever shell that is. */
export function AppProviders({ brand, Link, account, app, phones, money, children }: AppProvidersProps) {
  return (
    <BrandProvider brand={brand}>
      <LinkProvider Link={Link}>
        <AccountProvider account={account}>
          <AppAvailableProvider available={app}>
            <PhonesAvailableProvider available={phones}>
              <MoneyProvider shown={money}>{children}</MoneyProvider>
            </PhonesAvailableProvider>
          </AppAvailableProvider>
        </AccountProvider>
      </LinkProvider>
    </BrandProvider>
  );
}
