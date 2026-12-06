import { PrivacySettings, SettingsLayout } from "@livepeer/user-app";
import { privacyAccount } from "@livepeer/user-app/privacy";
import type { Metadata } from "next";

import { instance } from "@/lib/instance";

import release from "../../../../../../release.config.json";

export const metadata: Metadata = { title: "Privacy" };

export default async function PrivacyPage() {
  const { privacy, surfaces } = await instance();
  return (
    <SettingsLayout current="/settings/privacy">
      <PrivacySettings account={privacyAccount(privacy?.retainChats ?? true, surfaces.app)} source={`https://github.com/${release.org}/${release.repo}#readme`} />
    </SettingsLayout>
  );
}
