import "server-only";

import { instance } from "../instance";
import { personInvitations } from "../invitations";
import { paymentProvider } from "../operator/client";
import { operators } from "../operators";
import type { Standing } from "../operators/team";
import type { Identity } from "./types";

/**
 * Whether a finished sign-in may have a session. An instance that takes new accounts admits anyone. One that
 * is closed or invitation only admits its operators, people the payment provider has seen before, someone
 * arriving with an invitation to the team that can still be used, and a new person arriving through a link
 * made for new people while it has room (`docs/developer-only-instance.md`, S10), then and every time after.
 * That link is asked last, so someone who already has an account takes no place on it.
 */
export async function admitted(identity: Identity, standing: Standing, invitation: string | null, personInvitation: string | null = null): Promise<boolean> {
  const mode = (await instance()).auth?.signUp ?? "open";
  if (mode === "open" || standing.role === "operator") return true;
  if (invitation && (await operators().read(invitation)).state === "waiting") return true;
  if (await (await paymentProvider(true)).identity.isKnown(identity.userId)) return true;
  if (await personInvitations().admittedBefore(identity.userId)) return true;
  return personInvitation !== null && (await personInvitations().redeem(personInvitation, identity.userId));
}
