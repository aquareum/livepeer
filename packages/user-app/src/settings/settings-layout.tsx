"use client";

import { seesBalance } from "@livepeer/api-client/workspaces";
import { Page, TabNav } from "@livepeer/ui";
import type { ReactNode } from "react";

import { useAccount } from "../shell/account";
import { useAppAvailable, useGatewayChosen } from "../shell/app-available";
import { useLink } from "../shell/link";
import { AccountMoneyProvider, useMoney } from "../shell/money";
import { accountHref, useAccountBase } from "./account-base";
import { settingsTabs } from "./settings-tabs";

/** An account page under its tabs. `current` is its address at the top, whichever shell it is in. */
export function SettingsLayout(props: { current: string; children: ReactNode }) {
  return <AccountMoneyProvider><Tabbed {...props} /></AccountMoneyProvider>;
}

function Tabbed({ current, children }: { current: string; children: ReactNode }) {
  const Link = useLink();
  const app = useAppAvailable();
  const { ownerPays, usageInAdmin } = useMoney();
  const base = useAccountBase();
  const account = useAccount();
  const tabs = settingsTabs({ workspace: account?.kind === "workspace", balance: account === null || seesBalance(account), app, ownerPays, usage: !usageInAdmin, security: base !== "/studio/settings", gateway: useGatewayChosen() }).map((tab) => ({ ...tab, href: accountHref(tab.href, base) }));
  return (
    <Page title={base === "/studio/settings" ? "Settings" : "Your account"} tabs={<TabNav label="Settings" tabs={tabs} current={accountHref(current, base)} Link={Link} />}>
      {children}
    </Page>
  );
}
