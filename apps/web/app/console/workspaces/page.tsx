import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ConsoleWorkspaces } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";
import { operatorApi } from "@/lib/operator/client";
import { operators } from "@/lib/operators";
import { consoleListsWorkspaces, seatTeam } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Workspaces" };

export default async function WorkspacesPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const client = await operatorApi();
  // Where each person still has one account, they are on Customers.
  if (!consoleListsWorkspaces(await instance())) redirect(ADMIN_PATHS.customers);
  const { q } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 100) ?? "";
  await seatTeam(await operators().operators());
  const { data, source } = await client.listWorkspaces(search);
  return (
    <ConsoleWorkspaces
      workspaces={data.map(({ id, name, status, paid_by, member_count, spent, remaining }) => ({ id, name, paused: status === "paused", yours: paid_by === "instance", people: member_count, spent, left: remaining }))}
      search={search}
      sources={[{ name: "listWorkspaces", source }]}
    />
  );
}
