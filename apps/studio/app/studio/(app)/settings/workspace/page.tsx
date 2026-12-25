import { SettingsLayout, WorkspaceSettings } from "@livepeer/user-app";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { inviteMemberAction, leaveWorkspaceAction, removeMemberAction, renameWorkspaceAction, revokeInvitationAction, setMemberRoleAction, transferOwnershipAction } from "@/lib/actions";
import { workspace } from "@/lib/api";
import { reading } from "@/lib/page";

export const metadata: Metadata = { title: "Workspace" };

export default async function WorkspacePage() {
  const detail = await reading(workspace());
  // A personal account has no workspace page.
  if (!detail) redirect("/studio/settings");
  return (
    <SettingsLayout current="/settings/workspace">
      <WorkspaceSettings detail={detail} rename={renameWorkspaceAction} invite={inviteMemberAction} revokeInvitation={revokeInvitationAction} setRole={setMemberRoleAction} remove={removeMemberAction} transfer={transferOwnershipAction} leave={leaveWorkspaceAction} />
    </SettingsLayout>
  );
}
