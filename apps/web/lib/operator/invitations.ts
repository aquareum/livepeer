import "server-only";

import type { OperatorClient } from "@livepeer/api-client";
import type { PersonInvitationRow } from "@livepeer/operator-console";

import { namesOf } from "./users";

/**
 * The links for new people as the console lists them: each with the names of whoever came through it, read
 * from sign-in for this page and never kept. Someone sign-in gives no name for is listed by their id.
 */
export async function personInvitationRows(client: OperatorClient): Promise<PersonInvitationRow[]> {
  const invitations = (await client.listPersonInvitations()).data;
  const ids = [...new Set(invitations.flatMap((invitation) => invitation.joined.map((join) => join.user_id)))];
  const names = ids.length > 0 ? await namesOf(client, ids).catch(() => new Map<string, string>()) : new Map<string, string>();
  return invitations.map((invitation) => ({ ...invitation, people: invitation.joined.map((join) => ({ ...join, name: names.get(join.user_id) ?? null })) }));
}
