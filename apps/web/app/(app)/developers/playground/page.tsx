import { DevelopersLayout } from "@livepeer/user-app";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ApiPlayground } from "@/components/api-view";
import { settingsPath } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Playground" };

export default async function Page({ searchParams }: { searchParams: Promise<{ model?: string | string[] }> }) {
  const [config, { model }] = await Promise.all([instance(), searchParams]);
  if (config.surfaces.app) redirect(`/studio/api/playground${typeof model === "string" ? `?model=${encodeURIComponent(model)}` : ""}`);
  return (
    <DevelopersLayout current="/playground" surfaces={config.surfaces}>
      <ApiPlayground model={model} jobs={{ href: `${settingsPath(config)}/usage`, label: "Usage" }} />
    </DevelopersLayout>
  );
}
