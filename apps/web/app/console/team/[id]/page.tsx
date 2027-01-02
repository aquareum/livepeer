import { mockProvider } from "@livepeer/api-client";
import { adminOpenToAll } from "@livepeer/config";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PersonDetail } from "@/components/person-detail";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";
import { personTitle } from "@/lib/operator/page-titles";
import { operators } from "@/lib/operators";
import { companyWorkspace } from "@/lib/workspaces";

type Props = { params: Promise<{ id: string }> };

export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: await personTitle(decodeURIComponent((await params).id)) });

export default async function TeammatePage({ params }: Props) {
  const id = decodeURIComponent((await params).id);
  // Where customers sign in, only those who run the instance, and the people in the company's workspace, are the team.
  const company = await companyWorkspace();
  const members = company ? await mockProvider().workspaces.listMembers(company.id) : [];
  if (!adminOpenToAll(await instance()) && ![...members, ...(await operators().operators())].some((person) => person.user_id === id)) notFound();
  return <PersonDetail id={id} back={{ href: ADMIN_PATHS.team, label: "Team" }} />;
}
