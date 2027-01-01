"use client";

import { Page, TabNav } from "@livepeer/ui";
import type { ReactNode } from "react";

import { useAccount } from "../shell/account";
import { useAppAvailable, useGatewayChosen } from "../shell/app-available";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { accountHref, useAccountBase } from "./account-base";
import { settingsTabs } from "./settings-tabs";

/** An account page under its tabs. `current` is its address at the top, whichever shell it is in. */
export function SettingsLayout({ current, children }: { current: string; children: ReactNode }) {
  const Link = useLink();
  const app = useAppAvailable();
  const { ownerPays, usageInAdmin } = useMoney();
  const base = useAccountBase();
  const tabs = settingsTabs({ workspace: useAccount()?.kind === "workspace", app, ownerPays, usage: !usageInAdmin, security: base !== "/studio/settings", gateway: useGatewayChosen() }).map((tab) => ({ ...tab, href: accountHref(tab.href, base) }));
  return (
    <Page title={base === "/studio/settings" ? "Settings" : "Your account"} tabs={<TabNav label="Settings" tabs={tabs} current={accountHref(current, base)} Link={Link} />}>
      {children}
    </Page>
  );
}
