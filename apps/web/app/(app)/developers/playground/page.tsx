import { DevelopersLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { ApiPlayground } from "@/components/api-view";
import { settingsPath } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Playground" };

export default async function Page({ searchParams }: { searchParams: Promise<{ model?: string | string[] }> }) {
  const config = await instance();
  return (
    <DevelopersLayout current="/playground" surfaces={config.surfaces}>
      <ApiPlayground model={(await searchParams).model} jobs={{ href: `${settingsPath(config)}/usage`, label: "See what you’ve used" }} />
    </DevelopersLayout>
  );
}
