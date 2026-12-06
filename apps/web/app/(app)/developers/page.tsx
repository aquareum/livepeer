import { DevelopersLayout, DevelopersOverview, OverviewActions } from "@livepeer/user-app";
import type { Metadata } from "next";

import { getSession } from "@/lib/auth/session";
import { developerTabs } from "@/lib/developers";
import { instance } from "@/lib/instance";
import { origin } from "@/lib/origin";

export const metadata: Metadata = { title: "Developers" };

export default async function DevelopersPage() {
  const { name, surfaces } = await instance();
  const signedIn = (await getSession()) !== null;
  // With no user app this page is the front door: a visitor is told what the service does and how to start.
  const greeting = !surfaces.app && !signedIn;
  return (
    <DevelopersLayout
      current="/developers"
      available={developerTabs(surfaces)}
      surfaces={surfaces}
      {...(greeting ? { title: `Build with ${name}`, actions: <OverviewActions signInHref="/sign-in?next=%2Fdevelopers" /> } : {})}
    >
      <DevelopersOverview origin={await origin()} instanceName={name} surfaces={surfaces} signedIn={signedIn} />
    </DevelopersLayout>
  );
}
