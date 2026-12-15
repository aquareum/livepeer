import { DevelopersLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { ApiExamples } from "@/components/api-view";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Examples" };

export default async function Page() {
  const { surfaces } = await instance();
  return (
    <DevelopersLayout current="/examples" surfaces={surfaces}>
      <ApiExamples />
    </DevelopersLayout>
  );
}
