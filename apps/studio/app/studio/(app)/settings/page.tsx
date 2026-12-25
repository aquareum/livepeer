import { ProfileSettings, SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { deleteAccountAction } from "@/lib/actions";
import { me } from "@/lib/api";
import { reading } from "@/lib/page";

export const metadata: Metadata = { title: "Settings" };

export default async function ProfilePage() {
  const { name, email, role } = await reading(me());
  return (
    <SettingsLayout current="/settings">
      <ProfileSettings name={name} email={email} role={role} signOutAction="/studio/sign-out" deleteAccount={deleteAccountAction} />
    </SettingsLayout>
  );
}
