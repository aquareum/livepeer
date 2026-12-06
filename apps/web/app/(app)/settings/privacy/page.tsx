import { PrivacySettings, SettingsLayout } from "@livepeer/user-app";
import { describePrivacy } from "@livepeer/user-app/privacy";
import type { Metadata } from "next";

import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Privacy" };

export default async function PrivacyPage() {
  const { privacy, surfaces } = await instance();
  return (
    <SettingsLayout current="/settings/privacy">
      <PrivacySettings description={describePrivacy(privacy?.retainChats ?? false, surfaces.app)} app={surfaces.app} />
    </SettingsLayout>
  );
}
