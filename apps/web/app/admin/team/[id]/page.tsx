import { adminOpenToAll } from "@livepeer/config";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PersonDetail } from "@/components/person-detail";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";
import { personTitle } from "@/lib/operator/page-titles";
import { operators } from "@/lib/operators";

type Props = { params: Promise<{ id: string }> };

export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: await personTitle(decodeURIComponent((await params).id)) });

export default async function TeammatePage({ params }: Props) {
  const id = decodeURIComponent((await params).id);
  // Where customers sign in, only those who run the instance are the team. Everyone else is on Customers.
  if (!adminOpenToAll(await instance()) && !(await operators().operators()).some((operator) => operator.user_id === id)) notFound();
  return <PersonDetail id={id} back={{ href: ADMIN_PATHS.team, label: "Team" }} />;
}
