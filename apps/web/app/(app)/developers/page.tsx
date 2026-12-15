import { DevelopersLayout, OverviewActions } from "@livepeer/user-app";
import type { Metadata } from "next";

import { ApiOverview } from "@/components/api-view";
import { getSession } from "@/lib/auth/session";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "API" };

export default async function DevelopersPage() {
  const { name, surfaces } = await instance();
  // With no user app this page is the front door: a visitor is told what the service does and how to start.
  const greeting = !surfaces.app && (await getSession()) === null;
  return (
    <DevelopersLayout current="" surfaces={surfaces} {...(greeting ? { title: `Build with ${name}`, actions: <OverviewActions signInHref="/sign-in?next=%2Fdevelopers" /> } : {})}>
      <ApiOverview />
    </DevelopersLayout>
  );
}
