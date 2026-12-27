import { adminOpenToAll } from "@livepeer/config";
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

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const { session, role } = await requireOperator();
  const config = await instance();
  const { domain, surfaces } = config;
  const team = await teamManagement().view(role);
  // Not waited for: the page is the same without it, and it is asked of another service. Only an owner is told.
  const methods = role === "owner" ? signInMethodsOfAll(team.operators.map((operator) => operator.user_id)) : null;
  return <TeamPanel methods={methods} people={adminOpenToAll(config) ? await everyoneElse(config.auth?.signUp ?? "invite") : null} team={team} agents={await teamAgents().list()} reach={{ mcp: surfaces.mcp, api: surfaces.api }} me={session.userId} origin={domain ? `https://${domain}` : ""} leftTo={afterLeavingTeam(config)} />;
}

/** Those who belong and have no role, and everyone's budget. Where customers sign in, people are on Customers instead. */
async function everyoneElse(signUp: "open" | "invite" | "closed") {
  const client = await operatorApi();
  const [{ people, from }, invitations] = await Promise.all([userRows(client), personInvitationRows(client)]);
  const rows = people.map(({ id, name, email, status, spent, remaining }) => ({ id, name, email, status, spent, remaining }));
  return { rows, budgets: Object.fromEntries(rows.map((row) => [row.id, row])), invitations, signUp, names: from, signIn: from === "not_allowed" ? await signInConsole() : null };
}
