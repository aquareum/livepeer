import { GeneralSettings, SettingsLayout, SettingsUnavailable } from "@livepeer/user-app";
import type { Metadata } from "next";

import { updatePreferencesAction } from "@/lib/actions";
import { instance, preferences } from "@/lib/api";
import { orUnread } from "@/lib/page";

export const metadata: Metadata = { title: "General settings" };

export default async function GeneralPage() {
  const set = await orUnread(preferences());
  return (
    <SettingsLayout current="/settings/general">
      {set ? (
        <GeneralSettings initial={set} adultContentOffered={(await instance()).content.adult_content} update={updatePreferencesAction} />
      ) : (
        <SettingsUnavailable title="Your settings didn't load" body="Nothing was changed. What you set before is still in effect." href="/settings/general" />
      )}
    </SettingsLayout>
  );
}
