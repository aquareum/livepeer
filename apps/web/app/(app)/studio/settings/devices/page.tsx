import { DevicesSettings, SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { revokeBrowserAction, revokeDeviceAction, revokeOtherBrowsersAction } from "@/lib/actions";
import { getSession } from "@/lib/auth/session";
import { browserSessions } from "@/lib/browser-sessions";
import { devices } from "@/lib/devices";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Devices" };

export default async function DevicesPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  // With the app on phones switched off nobody has a phone signed in, and the page lists browsers only.
  const phones = (await instance()).surfaces.mobile === true;
  const [browsers, signedInDevices] = await Promise.all([browserSessions().list(session.userId, session.id), phones ? devices().list(session.userId, null) : []]);
  return (
    <SettingsLayout current="/settings/devices">
      <DevicesSettings browsers={browsers} revokeBrowser={revokeBrowserAction} revokeOtherBrowsers={revokeOtherBrowsersAction} devices={signedInDevices} revoke={revokeDeviceAction} />
    </SettingsLayout>
  );
}
