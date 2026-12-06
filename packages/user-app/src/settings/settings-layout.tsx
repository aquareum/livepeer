"use client";

import { Page, TabNav } from "@livepeer/ui";
import type { ReactNode } from "react";

import { useAccount } from "../shell/account";
import { usePhonesAvailable } from "../shell/app-available";
import { useLink } from "../shell/link";
import { settingsTabs } from "./settings-tabs";

export function SettingsLayout({ current, children }: { current: string; children: ReactNode }) {
  const Link = useLink();
  const tabs = settingsTabs({ workspace: useAccount()?.kind === "workspace", phones: usePhonesAvailable() });
  return (
    <Page title="Settings" width="narrow" tabs={<TabNav label="Settings" tabs={tabs} current={current} Link={Link} />}>
      {children}
    </Page>
  );
}
