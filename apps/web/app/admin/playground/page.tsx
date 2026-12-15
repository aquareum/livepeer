import { ConsolePage } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ApiPlayground } from "@/components/api-view";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Playground" };

export default async function Page({ searchParams }: { searchParams: Promise<{ model?: string | string[] }> }) {
  const { surfaces } = await instance();
  return (
    <ConsolePage title="Playground" description={`Run any model or service${surfaces.api ? ", then copy the code that does the same" : " and see what comes back"}.`}>
      <ApiPlayground model={(await searchParams).model} jobs={{ href: ADMIN_PATHS.jobs, label: "Open Jobs" }} />
    </ConsolePage>
  );
}
