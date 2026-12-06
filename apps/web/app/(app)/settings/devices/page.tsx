import { DevicesSettings, SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { revokeDeviceAction } from "@/lib/actions";
import { getSession } from "@/lib/auth/session";
import { devices } from "@/lib/devices";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Devices" };

export default async function DevicesPage() {
  // With the app on phones switched off nobody has a phone signed in, and Settings has no tab for this page.
  if ((await instance()).surfaces.mobile !== true) notFound();
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return (
    <SettingsLayout current="/settings/devices">
      <DevicesSettings devices={await devices().list(session.userId, null)} revoke={revokeDeviceAction} />
    </SettingsLayout>
  );
}
