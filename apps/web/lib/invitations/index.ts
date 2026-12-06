import "server-only";

import { createHmac } from "node:crypto";

import { createPersonInvitations, type PersonInvitations } from "@livepeer/api-client";

import { sessionSecret } from "../auth/secret";
import { storeOver } from "../data/database";
import { postgresPersonInvitationStore } from "./postgres";

const store = storeOver(postgresPersonInvitationStore);

/**
 * The links that let new people make an account on an instance that isn't open to everyone
 * (`docs/developer-only-instance.md`, S10), kept in the instance's database. They are the instance's own
 * state in mock-only mode too, since sign-in is what uses them.
 *
 * A link is found by an HMAC keyed with SESSION_SECRET, so the table alone lets nobody in.
 */
export function personInvitations(): PersonInvitations {
  const secret = sessionSecret();
  return createPersonInvitations({ store: store(), hash: (token) => createHmac("sha256", `person-invitation.v1:${secret}`).update(token).digest("base64url") });
}
