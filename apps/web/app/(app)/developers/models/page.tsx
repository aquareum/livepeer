import { DevelopersLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { Catalogue } from "@/components/api-view";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Models and services" };

export default async function Page() {
  const { surfaces } = await instance();
  return (
    <DevelopersLayout current="/models" surfaces={surfaces}>
      <Catalogue />
    </DevelopersLayout>
  );
}
