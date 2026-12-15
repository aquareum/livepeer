import { DevelopersLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { ApiPlayground } from "@/components/api-view";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Playground" };

export default async function Page() {
  const { surfaces } = await instance();
  return (
    <DevelopersLayout current="/playground" surfaces={surfaces}>
      <ApiPlayground />
    </DevelopersLayout>
  );
}
