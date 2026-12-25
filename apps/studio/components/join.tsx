"use client";

import type { AccountInvitation } from "@livepeer/api-client/types";
import { JoinWorkspace } from "@livepeer/user-app";

import { acceptInvitationAction, declineInvitationAction } from "@/lib/actions";

/** An invitation waiting for the person who is signed in, answered by its id. */
export function Join({ invitation }: { invitation: AccountInvitation | null }) {
  return <JoinWorkspace invitation={invitation && { ...invitation, token: invitation.id, status: "pending" }} alreadyMember={false} accept={acceptInvitationAction} decline={declineInvitationAction} />;
}
