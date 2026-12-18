import { DataSourceBadge, MemorySettings, SettingsLayout, SettingsUnavailable } from "@livepeer/user-app";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { embedTextsAction, updatePreferencesAction } from "@/lib/actions";
import { api } from "@/lib/api";
import { chatUnavailable } from "@/lib/catalogue";
import { deviceAccount } from "@/lib/device-account";
import { isDev } from "@/lib/env";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Memory" };

export default async function MemoryPage() {
  // Memory belongs to the agent, and an instance without the app has none.
  if (!(await instance()).surfaces.app) notFound();
  const client = await api();
  const [preferences, agentModels, offerings] = await Promise.all([client.getPreferences().catch(() => null), client.listAgentModels(), client.listOfferings()]);
  if (!preferences) {
    return (
      <SettingsLayout current="/settings/memory">
        <SettingsUnavailable title="Your settings didn't load" body="Nothing was changed. What this browser remembers is still here." href="/settings/memory" />
      </SettingsLayout>
    );
  }
  return (
    <SettingsLayout current="/settings/memory">
      <MemorySettings initial={preferences.data} update={updatePreferencesAction} deviceAccount={await deviceAccount()} embedTexts={embedTextsAction} chatAvailable={!chatUnavailable(agentModels, offerings.data)} />
      {isDev ? <DataSourceBadge sources={[{ name: "getPreferences", source: preferences.source }, { name: "embedTexts", source: (await client.embedTexts([])).source }]} /> : null}
    </SettingsLayout>
  );
}
