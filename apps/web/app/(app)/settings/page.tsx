import { ProfileSettings, SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { deleteAccountAction } from "@/lib/actions";
import { getSession } from "@/lib/auth/session";
import { operatorRoleOf } from "@/lib/operator/client";

export const metadata: Metadata = { title: "Settings" };

export default async function ProfilePage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return (
    <SettingsLayout current="/settings">
      <ProfileSettings name={session.name} email={session.email} teamRole={await operatorRoleOf(session)} signOutAction="/auth/sign-out" deleteAccount={deleteAccountAction} />
    </SettingsLayout>
  );
}
