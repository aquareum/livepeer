"use client";

import { Page, TabNav } from "@livepeer/ui";
import type { ReactNode } from "react";

import { useAccount } from "../shell/account";
import { useAppAvailable } from "../shell/app-available";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { settingsTabs } from "./settings-tabs";

export function SettingsLayout({ current, children }: { current: string; children: ReactNode }) {
  const Link = useLink();
  const app = useAppAvailable();
  const { ownerPays, usageInAdmin } = useMoney();
  const tabs = settingsTabs({ workspace: useAccount()?.kind === "workspace", app, ownerPays, usage: !usageInAdmin });
  return (
    <Page title={app ? "Settings" : "Your account"} width="narrow" tabs={<TabNav label="Settings" tabs={tabs} current={current} Link={Link} />}>
      {children}
    </Page>
  );
}
