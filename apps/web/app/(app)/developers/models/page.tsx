import { DevelopersLayout } from "@livepeer/user-app";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Catalogue } from "@/components/api-view";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Models" };

export default async function Page() {
  const { surfaces } = await instance();
  if (surfaces.app) redirect("/studio/api/models");
  return (
    <DevelopersLayout current="/models" surfaces={surfaces}>
      <Catalogue />
    </DevelopersLayout>
  );
}
