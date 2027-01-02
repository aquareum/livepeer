import "server-only";

import { NotAllowed, mockProvider, type NewOperatorInvitation, type OperatorRole, type OperatorTeam, type TeamOperator } from "@livepeer/api-client";

import { agentConnections } from "../agents";
import { operatorAudit, operatorDevices } from "../operator-devices";
import { buildOperatorClient } from "../operator/client";
import { companyWorkspaces, seatTeam } from "../workspaces";
import { operators } from "./index";
import type { Person, TeamChange } from "./store";

/** Whoever is changing the team, as the audit log names them. The instance's own API token has no person. */
export interface TeamActor {
  userId: string;
  name: string;
}

/**
 * Changes to the team as the console and the API make them: each is written to the audit log, and taking
 * someone off the team ends the console on their phones and the keys they made in the same breath. Where the company
 * has a workspace, the team is the people in it, and their part there follows their role. Whether the caller may make the
 * change is decided before this is reached.
 */
export interface TeamManagement {
  /** The team as someone with this role sees it. Only an owner is shown the invitations waiting. */
  view(role: OperatorRole): Promise<OperatorTeam>;
  /** Someone's role on the team now. Null for anyone not on it. */
  roleOf(userId: string): Promise<OperatorRole | null>;
  invite(actor: TeamActor, role: OperatorRole): Promise<NewOperatorInvitation>;
  revokeInvitation(actor: TeamActor, id: string): Promise<boolean>;
  add(actor: TeamActor, person: Person, role: OperatorRole): Promise<TeamOperator>;
  setRole(actor: TeamActor, userId: string, role: OperatorRole): Promise<TeamChange>;
  /** Takes only the console away: they stay on the team with no role. */
  takeRole(actor: TeamActor, userId: string): Promise<TeamChange>;
  /**
   * Takes someone off the team: the console, the company's workspaces, and the keys and agents that are their own. The
   * instance's shared keys go on working, whoever made them, and so does their account.
   */
  remove(actor: TeamActor, userId: string): Promise<TeamChange>;
}

export function teamManagement(): TeamManagement {
  const team = operators();
  const audit = operatorAudit();
  const wrote = (actor: TeamActor, operation: string, target: string, detail: string) => audit.write("change", { ...actor, deviceId: null, deviceName: null }, { operation, target, detail });

  /** After a change to who has which role. */
  const reseat = async () => {
    await seatTeam(await team.operators());
    return companyWorkspaces();
  };
  /** Takes the role, and with it the console on their phones. */
  const takeConsole = async (userId: string, why: string): Promise<TeamChange> => {
    const change = await team.remove(userId);
    if (change === "done") await operatorDevices().revokeUser(userId, why);
    return change;
  };

  return {
    async view(role) {
      return { role, operators: await team.operators(), invitations: role === "owner" ? await team.invitations() : [] };
    },
    roleOf: (userId) => team.role(userId),
    async invite(actor, role) {
      const invitation = await team.invite(role, actor.userId);
      await wrote(actor, "operator_create_invitation", invitation.id, role);
      return invitation;
    },
    async revokeInvitation(actor, id) {
      const revoked = await team.revoke(id);
      if (revoked) await wrote(actor, "operator_revoke_invitation", id, "revoked");
      return revoked;
    },
    async add(actor, person, role) {
      const added = await team.add(person, role, actor.userId);
      await wrote(actor, "operator_add_operator", person.userId, added.role);
      await reseat();
      const listed = (await team.operators()).find((operator) => operator.user_id === person.userId);
      if (!listed) throw new Error("The person was added to the team but is no longer on it.");
      return listed;
    },
    async setRole(actor, userId, role) {
      const change = await team.setRole(userId, role);
      if (change === "done") {
        await wrote(actor, "operator_set_operator_role", userId, role);
        await reseat();
      }
      return change;
    },
    async takeRole(actor, userId) {
      const change = await takeConsole(userId, "operator role removed");
      if (change === "done") {
        await wrote(actor, "operator_set_operator_role", userId, "none");
        await reseat();
      }
      return change;
    },
    async remove(actor, userId) {
      const leaving = actor.userId === userId;
      const change = await takeConsole(userId, leaving ? "left the team" : "removed from the team");
      const [company, ...others] = await reseat();
      const { workspaces } = mockProvider();
      const member = company !== undefined && (await workspaces.listMembers(company.id)).some((entry) => entry.user_id === userId);
      // Someone with no role is on the team all the same, where it is the people in the company's workspace.
      if (change !== "done" && !(change === "missing" && member)) return change;
      await wrote(actor, "operator_remove_operator", userId, leaving ? "left" : "removed");
      for (const workspace of company ? [company, ...others] : [null]) await takeOut(workspace?.id ?? null, userId);
      return "done";
    },
  };
}

/**
 * Takes someone out of one of the company's workspaces, with the keys and agents of theirs that spend from it. Null is
 * the instance where it has no workspaces, and everyone has one account.
 */
export async function takeOut(workspaceId: string | null, userId: string): Promise<void> {
  const client = await buildOperatorClient();
  if (workspaceId && (await mockProvider().workspaces.listMembers(workspaceId)).some((member) => member.user_id === userId)) await client.removeFromWorkspace(workspaceId, userId);
  const own = (await client.listPeopleApiKeys(workspaceId ?? undefined)).data.filter((key) => key.user_id === userId && key.status !== "revoked");
  for (const { id } of own) await client.revokePersonApiKey(id);
  await agentConnections().endOwn(userId, workspaceId);
}

/**
 * Someone leaves one of the company's workspaces from their own settings. The first is the team itself, so leaving it
 * is leaving the team. Refused in words when they can't.
 */
export async function leaveCompany(person: TeamActor, workspaceId: string): Promise<void> {
  const [first] = await companyWorkspaces();
  if (first && first.id !== workspaceId) {
    if ((await operators().role(person.userId)) === "owner") throw new NotAllowed("Owners of this instance are in every workspace of its own.");
    return takeOut(workspaceId, person.userId);
  }
  const change = await teamManagement().remove(person, person.userId);
  if (change !== "done") throw new NotAllowed(TEAM_REFUSALS[change]);
}

/** Why a change to someone's place on the team was refused, for whoever asked. */
export const TEAM_REFUSALS: Record<Exclude<TeamChange, "done">, string> = {
  missing: "That person isn't on the team any more.",
  last_owner: "The team needs an owner. Make someone else an owner first.",
  from_provider: "Your identity provider puts this person on the team. Change it there.",
};
