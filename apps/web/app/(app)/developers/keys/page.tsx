import { DevelopersLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { OwnKeys } from "@/components/api-view";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Keys" };

export default async function Page() {
  const { surfaces } = await instance();
  return (
    <DevelopersLayout current="/keys" surfaces={surfaces}>
      <OwnKeys />
    </DevelopersLayout>
  );
}
