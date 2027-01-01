import { DevelopersLayout } from "@livepeer/user-app";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ApiKeysAndCode } from "@/components/api-view";
import { getSession } from "@/lib/auth/session";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "API" };

export default async function DevelopersPage() {
  const { name, surfaces } = await instance();
  // Where there is a Studio these are pages of it, and only there are its people asked to confirm it is them before making a key.
  if (surfaces.app) redirect("/studio/api");
  // With no user app this page is the front door: a visitor is told what the service does and how to start.
  const greeting = (await getSession()) === null;
  return (
    <DevelopersLayout current="" surfaces={surfaces} {...(greeting ? { title: `Build with ${name}` } : {})}>
      <ApiKeysAndCode />
    </DevelopersLayout>
  );
}
