import { PrivacySettings, SettingsLayout } from "@livepeer/user-app";
import { privacyAccount } from "@livepeer/user-app/privacy";
import type { Metadata } from "next";

import { privacy } from "@/lib/api";
import { reading } from "@/lib/page";

export const metadata: Metadata = { title: "Privacy" };

export default async function PrivacyPage() {
  const { source } = await reading(privacy());
  return <SettingsLayout current="/settings/privacy"><PrivacySettings account={privacyAccount()} source={source ?? ""} /></SettingsLayout>;
}
