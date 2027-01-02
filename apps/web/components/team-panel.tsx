"use client";

import type { HeldSignInMethod, OperatorTeam, TeamAgent } from "@livepeer/api-client";
import { TeamAgents, TeamView, type PeopleNames, type PersonInvitationRow, type SignInConsole, type TeamCompany, type TeamKey, type TeamPerson } from "@livepeer/console";

import { addTeamAgentAction, createPersonInvitationAction, inviteOperatorAction, inviteToCompanyAction, removeOperatorAction, removeTeamAgentAction, replaceTeamAgentKeyAction, revokeCompanyInvitationAction, revokeInvitationAction, revokePersonInvitationAction, setOperatorRoleAction, setTeamAgentPermissionsAction, setTeamAgentPausedAction } from "@/lib/operator/actions";

import { ConsoleLink } from "./console";

interface Props {
  team: OperatorTeam;
  methods: Promise<Record<string, HeldSignInMethod[]>> | null;
  agents: TeamAgent[];
  reach: { mcp: boolean; api: boolean };
  company: Omit<TeamCompany, "invite" | "revoke"> | null;
  keys: Record<string, TeamKey[]>;
  people: { rows: TeamPerson[]; budgets: Record<string, TeamPerson>; invitations: PersonInvitationRow[]; signUp: "open" | "invite" | "closed"; names: PeopleNames; signIn: SignInConsole | null } | null;
  me: string;
  origin: string;
  leftTo: string | null;
}

/**
 * The Team page, wired to its actions. Someone who leaves has no console to stay in: they go to the app if
 * the instance has one, to the developer console if that is what it has, or else to sign-in (leaving signed
 * them out), by a full page load so nothing of the console is left on screen.
 */
export function TeamPanel({ team, methods, agents, reach, company, keys, people, me, origin, leftTo }: Props) {
  return (
    <TeamView
      team={team}
      methods={methods}
      keys={keys}
      company={company ? { ...company, invite: inviteToCompanyAction, revoke: revokeCompanyInvitationAction } : null}
      {...(people ? { people: { rows: people.rows, budgets: people.budgets, names: people.names, signIn: people.signIn, invitations: { invitations: people.invitations, signUp: people.signUp, origin, create: createPersonInvitationAction, revoke: revokePersonInvitationAction } } } : {})}
      agents={<TeamAgents agents={agents} origin={origin} mcp={reach.mcp} api={reach.api} add={addTeamAgentAction} setPaused={setTeamAgentPausedAction} setPermissions={setTeamAgentPermissionsAction} replaceKey={replaceTeamAgentKeyAction} remove={removeTeamAgentAction} />}
      Link={ConsoleLink}
      me={me}
      origin={origin}
      invite={inviteOperatorAction}
      revokeInvitation={revokeInvitationAction}
      setRole={setOperatorRoleAction}
      remove={removeOperatorAction}
      onLeft={() => window.location.assign(leftTo ?? "/sign-in")}
    />
  );
}
