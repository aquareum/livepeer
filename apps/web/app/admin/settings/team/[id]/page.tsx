import { adminOpenToAll } from "@livepeer/config";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PersonDetail } from "@/components/person-detail";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "Person" };

export default async function TeammatePage({ params }: { params: Promise<{ id: string }> }) {
  // Where customers sign in, the people here are customers and each has a page there.
  if (!adminOpenToAll(await instance())) notFound();
  return <PersonDetail id={decodeURIComponent((await params).id)} back={{ href: ADMIN_PATHS.team, label: "Team" }} />;
}
