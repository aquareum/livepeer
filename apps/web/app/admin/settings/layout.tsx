import type { ReactNode } from "react";

import { Section } from "@/components/console";
import { settingsTabs } from "@/lib/admin-nav";
import { instance } from "@/lib/instance";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  return <Section title="Settings" tabs={settingsTabs(await instance())}>{children}</Section>;
}
