import { DevelopersLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { ApiPlayground } from "@/components/api-view";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Playground" };

export default async function Page({ searchParams }: { searchParams: Promise<{ model?: string | string[] }> }) {
  const { surfaces } = await instance();
  return (
    <DevelopersLayout current="/playground" surfaces={surfaces}>
      <ApiPlayground model={(await searchParams).model} jobs={{ href: "/settings/usage", label: "See what you’ve used" }} />
    </DevelopersLayout>
  );
}
