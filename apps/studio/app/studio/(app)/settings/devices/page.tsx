import { DevicesSettings, SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { revokeBrowserAction, revokeDeviceAction, revokeOtherBrowsersAction } from "@/lib/actions";
import { browsers, instance, phones } from "@/lib/api";
import { reading } from "@/lib/page";

export const metadata: Metadata = { title: "Devices" };

export default async function DevicesPage() {
  // With the app on phones switched off nobody has a phone signed in, and the page lists browsers only.
  const { surfaces } = await instance();
  const [signedIn, devices] = await reading(Promise.all([browsers(), surfaces.mobile ? phones() : []]));
  return (
    <SettingsLayout current="/settings/devices">
      <DevicesSettings browsers={signedIn} revokeBrowser={revokeBrowserAction} revokeOtherBrowsers={revokeOtherBrowsersAction} devices={devices} revoke={revokeDeviceAction} />
    </SettingsLayout>
  );
}
