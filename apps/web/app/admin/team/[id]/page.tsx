import { adminOpenToAll } from "@livepeer/config";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PersonDetail } from "@/components/person-detail";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";
import { operators } from "@/lib/operators";

export const metadata: Metadata = { title: "Person" };

export default async function TeammatePage({ params }: { params: Promise<{ id: string }> }) {
  const id = decodeURIComponent((await params).id);
  // Where customers sign in, only those who run the instance are the team. Everyone else is on Customers.
  if (!adminOpenToAll(await instance()) && !(await operators().operators()).some((operator) => operator.user_id === id)) notFound();
  return <PersonDetail id={id} back={{ href: ADMIN_PATHS.team, label: "Team" }} />;
}
