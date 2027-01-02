import { DataSourceBadge, SettingsLayout, WorkspaceSettings } from "@livepeer/user-app";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  createWorkspaceAction,
  inviteMemberAction,
  leaveWorkspaceAction,
  removeMemberAction,
  renameWorkspaceAction,
  revokeInvitationAction,
  setMemberLimitAction,
  setMemberRoleAction,
  transferOwnershipAction,
} from "@/lib/actions";
import { ACCOUNT_PATH, adminAccountAt, settingsPath } from "@/lib/admin-paths";
import { api } from "@/lib/api";
import { isDev } from "@/lib/env";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "People" };

export default async function WorkspacePage() {
  const workspace = await (await api()).getWorkspace();
  // Where there are no workspaces there is no such page.
  if (!workspace.data) redirect(adminAccountAt((await headers()).get("x-pathname") ?? "") ? ACCOUNT_PATH : settingsPath(await instance()));
  return (
    <SettingsLayout current="/settings/workspace">
      <WorkspaceSettings
        detail={workspace.data}
        rename={renameWorkspaceAction}
        invite={inviteMemberAction}
        revokeInvitation={revokeInvitationAction}
        setRole={setMemberRoleAction}
        setLimit={setMemberLimitAction}
        remove={removeMemberAction}
        transfer={transferOwnershipAction}
        leave={leaveWorkspaceAction}
        create={createWorkspaceAction}
      />
      {isDev ? <DataSourceBadge sources={[{ name: "getWorkspace", source: workspace.source }]} /> : null}
    </SettingsLayout>
  );
}
