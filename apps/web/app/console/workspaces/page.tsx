import type { WorkspaceRow } from "@livepeer/console";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ConsoleWorkspaces } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";
import { operatorApi } from "@/lib/operator/client";
import { personInvitationRows } from "@/lib/operator/invitations";
import { operators } from "@/lib/operators";
import { companyWorkspace, consoleListsWorkspaces, seatTeam } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Workspaces" };

const at = (path: string, id: string) => `${path}/${encodeURIComponent(id)}`;

/** Everyone who makes things here, by the workspace that pays, with the customers an owner's own backend made after them. */
export default async function WorkspacesPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const client = await operatorApi();
  const config = await instance();
  // Where each person still has one account, they are listed as customers.
  if (!consoleListsWorkspaces(config)) redirect(ADMIN_PATHS.customers);
  const company = await companyWorkspace();
  if (company) await seatTeam(company, await operators().operators());
  const { q } = await searchParams;
  const search = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 100) ?? "";
  const needle = search.toLowerCase();
  const { provider } = client;
  const [workspaces, made, invitations] = await Promise.all([client.listWorkspaces(search), provider.features.customers ? provider.customers.list() : [], personInvitationRows(client)]);
  const found = made.filter((customer) => !needle || [customer.id, customer.external_id, customer.name, customer.email].some((value) => value?.toLowerCase().includes(needle)));
  const rows: WorkspaceRow[] = [
    ...workspaces.data.map(({ id, name, paid_by, status, member_count, spent, remaining }) => ({ id, name, href: at(ADMIN_PATHS.workspaces, id), company: paid_by === "instance", paused: status === "paused", people: member_count, spent, left: remaining })),
    ...found.map(({ id, name, external_id, status, spent, limit }) => ({ id, name: name ?? external_id, href: at(ADMIN_PATHS.customers, id), company: false, paused: status !== "active", people: null, spent: Number(spent.amount), left: limit ? Number(limit.amount) - Number(spent.amount) : null })),
  ];
  return (
    <ConsoleWorkspaces
      rows={rows}
      search={search}
      invitations={{ invitations, signUp: config.auth?.signUp ?? "open", origin: config.domain ? `https://${config.domain}` : "" }}
      sources={[{ name: "listWorkspaces", source: workspaces.source }, ...(provider.features.customers ? [{ name: "customers.list", source: "mock" as const }] : [])]}
    />
  );
}
