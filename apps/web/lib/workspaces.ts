import "server-only";

import { mockProvider, operatorCan, type OperatorRole, type TeamOperator } from "@livepeer/api-client";
import type { Workspace, WorkspaceRole } from "@livepeer/api-client/provider";
import { modeOf, type InstanceConfig } from "@livepeer/config";

import { mockMode } from "./auth/secret";
import { instance } from "./instance";

/**
 * Whether everyone here works in a workspace. On sample data where the instance sells; a real instance keeps one account
 * for each person until its workspaces have a balance of their own (docs/workspaces.md, section 11).
 */
export const hasWorkspaces = (config: InstanceConfig): boolean => mockMode() && modeOf(config) === "merchant";

/** Whether the console lists workspaces, the company's own and its customers', where it otherwise lists customers. */
export const consoleListsWorkspaces = (config: InstanceConfig): boolean => hasWorkspaces(config) && config.surfaces.app;

/** The company's own workspace, whose people are the Team. Null where there is none, and the Team is those who run the instance. */
export async function companyWorkspace(): Promise<Workspace | null> {
  if (!consoleListsWorkspaces(await instance())) return null;
  return (await mockProvider().workspaces.list()).find((workspace) => workspace.paid_by === "instance") ?? null;
}

/** Someone's part in the company's workspace, from what they may do in the console. */
export const partOf = (role: OperatorRole | null): WorkspaceRole => (role === "owner" ? "owner" : role && operatorCan(role, "invite_people") ? "admin" : "member");

/**
 * Brings the company's workspace in line with the Team: whoever has a role in the console is in it with the part that
 * goes with the role, and whoever has none there is a member.
 */
export async function seatTeam(company: Workspace, team: ReadonlyArray<TeamOperator>): Promise<void> {
  const { workspaces } = mockProvider();
  const members = await workspaces.listMembers(company.id);
  for (const { user_id: id, name, email, role } of team) {
    if (members.find((member) => member.user_id === id)?.role !== partOf(role)) await workspaces.seat(company.id, { id, name, email }, partOf(role));
  }
  for (const { user_id: id, name, role } of members) {
    if (role !== "member" && !team.some((operator) => operator.user_id === id)) await workspaces.seat(company.id, { id, name }, "member");
  }
}
