import { USUAL_PRICING, type OperatorClient } from "@livepeer/api-client";
import type { Workspace } from "@livepeer/api-client/provider";
import { adminOpenToAll } from "@livepeer/config";
import type { TeamKey } from "@livepeer/console";
import type { Metadata } from "next";

import { TeamPanel } from "@/components/team-panel";
import { signInConsole } from "@/lib/auth/people";
import { signInMethodsOfAll } from "@/lib/auth/sign-in-methods";
import { instance } from "@/lib/instance";
import { operatorApi, requireOperator } from "@/lib/operator/client";
import { personInvitationRows } from "@/lib/operator/invitations";
import { userRows } from "@/lib/operator/users";
import { teamManagement } from "@/lib/operators/manage";
import { teamAgents } from "@/lib/team-agents";
import { afterLeavingTeam } from "@/lib/surfaces";
import { companyWorkspace, seatTeam } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const { session, role } = await requireOperator();
  const config = await instance();
  const { domain, surfaces } = config;
  const team = await teamManagement().view(role);
  const client = await operatorApi();
  const workspace = await companyWorkspace();
  if (workspace) await seatTeam(workspace, team.operators);
  const [company, keys] = await Promise.all([workspace ? companyOf(client, workspace) : null, role === "owner" ? keysMade(client, workspace?.id) : {}]);
  // Not waited for: the page is the same without it, and it is asked of another service. Only an owner is told.
  const methods = role === "owner" ? signInMethodsOfAll(team.operators.map((operator) => operator.user_id)) : null;
  return <TeamPanel methods={methods} company={company} keys={keys} people={!workspace && adminOpenToAll(config) ? await everyoneElse(config.auth?.signUp ?? "invite") : null} team={team} agents={await teamAgents().list()} reach={{ mcp: surfaces.mcp, api: surfaces.api }} me={session.userId} origin={domain ? `https://${domain}` : ""} leftTo={afterLeavingTeam(config)} />;
}

/** The company's workspace with everyone in it, what each used, and the links to it nobody has used. */
async function companyOf(client: OperatorClient, { id, name }: Workspace) {
  const detail = (await client.getWorkspace(id)).data;
  const people = (detail?.members ?? []).map((member) => ({ id: member.user_id, name: member.name, email: member.email, status: "active", spent: member.credits / USUAL_PRICING.creditsPerUsd, remaining: null }));
  const waiting = (detail?.invitations ?? []).filter(({ status }) => status === "pending").map((invitation) => ({ id: invitation.id, expires_at: invitation.expires_at, invited_by: invitation.invited_by_name }));
  return { name, left: detail?.remaining ?? null, people, waiting };
}

/** The keys people made that still work, by who made them: their own, which spend from the company's workspace where there is one, and the instance's shared ones. */
async function keysMade(client: OperatorClient, workspaceId: string | undefined): Promise<Record<string, TeamKey[]>> {
  const [own, shared] = await Promise.all([client.listPeopleApiKeys(workspaceId), client.listSharedApiKeys()]);
  const made: Record<string, TeamKey[]> = {};
  const add = (who: string, key: TeamKey) => (made[who] ??= []).push(key);
  for (const { id, label, user_id, status } of own.data) if (status !== "revoked" && status !== "expired") add(user_id, { id, label, shared: false });
  for (const { id, label, made_by, status } of shared.data ?? []) if (made_by && status !== "revoked" && status !== "expired") add(made_by, { id, label, shared: true });
  return made;
}

/** Those who belong and have no role, and everyone's budget. Where customers sign in, people are on Customers instead. */
async function everyoneElse(signUp: "open" | "invite" | "closed") {
  const client = await operatorApi();
  const [{ people, from }, invitations] = await Promise.all([userRows(client), personInvitationRows(client)]);
  const rows = people.map(({ id, name, email, status, spent, remaining }) => ({ id, name, email, status, spent, remaining }));
  return { rows, budgets: Object.fromEntries(rows.map((row) => [row.id, row])), invitations, signUp, names: from, signIn: from === "not_allowed" ? await signInConsole() : null };
}
