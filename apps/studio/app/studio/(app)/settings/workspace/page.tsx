import { SettingsLayout, WorkspaceSettings } from "@livepeer/user-app";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { createWorkspaceAction, inviteMemberAction, leaveWorkspaceAction, removeMemberAction, renameWorkspaceAction, revokeInvitationAction, setMemberLimitAction, setMemberRoleAction, transferOwnershipAction } from "@/lib/actions";
import { workspace } from "@/lib/api";
import { reading } from "@/lib/page";

export const metadata: Metadata = { title: "People" };

export default async function WorkspacePage() {
  const detail = await reading(workspace());
  // Where the gateway has no workspaces there is no such page.
  if (!detail) redirect("/studio/settings");
  return (
    <SettingsLayout current="/settings/workspace">
      <WorkspaceSettings detail={detail} rename={renameWorkspaceAction} invite={inviteMemberAction} revokeInvitation={revokeInvitationAction} setRole={setMemberRoleAction} setLimit={setMemberLimitAction} remove={removeMemberAction} transfer={transferOwnershipAction} leave={leaveWorkspaceAction} create={createWorkspaceAction} />
    </SettingsLayout>
  );
}
