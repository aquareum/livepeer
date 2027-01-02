import "server-only";

import { mockProvider, operatorCan, type OperatorRole, type TeamOperator } from "@livepeer/api-client";
import type { PaymentProvider, Workspace, WorkspaceRole } from "@livepeer/api-client/provider";
import { modeOf, type InstanceConfig } from "@livepeer/config";

import { mockMode } from "./auth/secret";
import { instance } from "./instance";
import { withWorkspaces, workspaceJobs, workspaceKey, workspacesAreReal, keptWorkspaces } from "./workspace-store";

/**
 * Whether everyone here works in a workspace. On sample data where the instance sells; a real instance keeps one account
 * for each person until its workspaces have a balance of their own (docs/workspaces.md, section 11).
 */
export const hasWorkspaces = (config: InstanceConfig): boolean => (mockMode() || workspacesAreReal()) && modeOf(config) === "merchant";

/** Where workspaces are: the instance's own, or the sample ones. */
export const workspaceStore = (): PaymentProvider["workspaces"] => (workspacesAreReal() ? withWorkspaces(mockProvider()).workspaces : mockProvider().workspaces);

/** Whether the console lists workspaces, the company's own and its customers', where it otherwise lists customers. */
export const consoleListsWorkspaces = (config: InstanceConfig): boolean => hasWorkspaces(config) && config.surfaces.app;

/** The company's own workspaces, which the instance pays for. The first is the one everyone on the Team is in. */
export async function companyWorkspaces(): Promise<Workspace[]> {
  if (!consoleListsWorkspaces(await instance())) return [];
  return (await workspaceStore().list()).filter((workspace) => workspace.paid_by === "instance").sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** The one whose people are the Team. Null where there is none, and the Team is those who run the instance. */
export const companyWorkspace = async (): Promise<Workspace | null> => (await companyWorkspaces())[0] ?? null;

/** The accounts that are the team's and not a customer's: each person's who runs the instance, and its workspaces. Nothing used in one was sold. */
export async function teamAccounts(): Promise<string[]> {
  const { operators } = await import("./operators");
  const [team, workspaces] = await Promise.all([operators().operators(), companyWorkspaces()]);
  return [...team.map(({ user_id: id }) => id), ...workspaces.map(({ id }) => id)];
}

/** Someone's part in the company's workspaces, from what they may do in the console. */
export const partOf = (role: OperatorRole | null): WorkspaceRole => (role === "owner" ? "owner" : role && operatorCan(role, "invite_people") ? "admin" : "member");

let teamIsOpen = false;

/**
 * Sees that whoever runs the instance has its first workspace before anyone is given one of their own, so a teammate who
 * opens Studio before the console starts in the right one. Once for each server.
 */
export async function openTeamFirst(): Promise<void> {
  if (teamIsOpen || !workspacesAreReal()) return;
  const { operators } = await import("./operators");
  await seatTeam(await operators().operators());
  teamIsOpen = (await companyWorkspaces()).length > 0;
}

/**
 * Brings the company's workspaces in line with the Team. Everyone with a role in the console is in the first, and every
 * owner is in all of them. Wherever someone is, their part goes with their role, and with none they are a member.
 */
export async function seatTeam(team: ReadonlyArray<TeamOperator>): Promise<void> {
  const workspaces = workspaceStore();
  const owner = team.find(({ role }) => role === "owner");
  if (owner && workspacesAreReal() && consoleListsWorkspaces(await instance()) && (await companyWorkspaces()).length === 0) {
    await keptWorkspaces().openTeam({ id: owner.user_id, name: owner.name, email: owner.email });
    // Given its account now, so the console can say what is in it and add to it.
    for (const { id } of await companyWorkspaces()) await workspaceKey(id);
  }
  for (const [index, { id: workspace }] of (await companyWorkspaces()).entries()) {
    const members = await workspaces.listMembers(workspace);
    for (const { user_id: id, name, email, role } of team) {
      const now = members.find((member) => member.user_id === id)?.role;
      if (now !== partOf(role) && (now !== undefined || index === 0 || role === "owner")) await workspaces.seat(workspace, { id, name, email }, partOf(role));
    }
    for (const { user_id: id, name, role } of members) {
      if (role !== "member" && !team.some((operator) => operator.user_id === id)) await workspaces.seat(workspace, { id, name }, "member");
    }
  }
}

/** What someone spent in a workspace, as the network charged it. */
async function spentIn(workspaceId: string, userId: string): Promise<number> {
  const summary = (await workspaceJobs()?.usageOf(workspaceId, userId, 1, 0))?.summary ?? (await mockProvider().usage.getUsageSummary({ userId: workspaceId, memberId: userId }));
  return Number(summary.wholesale.amount);
}

/**
 * The customers among some people, each with the workspaces they share with others. Everyone has one of their own, so it
 * isn't named. What they spent is what they spent in all of them. Someone on the team is a customer too when they share any the company doesn't pay for or have spent in their own, and says so.
 */
export async function workspacesOfEach<Row extends { id: string; spent: number | null }>(people: ReadonlyArray<Row>): Promise<Array<Row & { workspaces: Array<{ id: string; name: string }>; teammate: boolean }>> {
  const workspaces = workspaceStore();
  const company = await companyWorkspace();
  const team = new Set(company ? (await workspaces.listMembers(company.id)).map((member) => member.user_id) : []);
  const rows = await Promise.all(
    people.map(async (person) => {
      const theirs = (await workspaces.listForUser(person.id)).map(({ workspace }) => workspace).filter((workspace) => workspace.paid_by !== "instance");
      const teammate = team.has(person.id);
      if (teammate && theirs.length === 0) return [];
      const shared = theirs.filter(({ id }) => id !== person.id);
      // An account only they are in has its total already. In any with others, what they spent is told apart.
      const alone = theirs.some(({ id, member_count }) => id === person.id && member_count === 1);
      const there = await Promise.all((alone ? shared : theirs).map(({ id }) => spentIn(id, person.id)));
      const spent = there.reduce((sum, each) => sum + each, alone ? (person.spent ?? 0) : 0);
      // Everyone has one of their own, so a teammate who has never used theirs isn't a customer for it.
      if (teammate && shared.length === 0 && spent === 0) return [];
      return [{ ...person, spent, workspaces: shared.map(({ id, name }) => ({ id, name })), teammate }];
    }),
  );
  return rows.flat();
}
