import { MemorySettings, SettingsLayout, SettingsUnavailable } from "@livepeer/user-app";
import type { Metadata } from "next";

import { embedTextsAction, updatePreferencesAction } from "@/lib/actions";
import { chatAvailability, me, preferences } from "@/lib/api";
import { deviceAccountOf, orUnread, reading } from "@/lib/page";

export const metadata: Metadata = { title: "Memory" };

export default async function MemoryPage() {
  const [who, chat, set] = await Promise.all([reading(me()), reading(chatAvailability()), orUnread(preferences())]);
  return (
    <SettingsLayout current="/settings/memory">
      {set ? (
        <MemorySettings initial={set} update={updatePreferencesAction} deviceAccount={await deviceAccountOf(who)} embedTexts={embedTextsAction} chatAvailable={chat.available} />
      ) : (
        <SettingsUnavailable title="Your settings didn't load" body="Nothing was changed. What this browser remembers is still here." href="/settings/memory" />
      )}
    </SettingsLayout>
  );
}
