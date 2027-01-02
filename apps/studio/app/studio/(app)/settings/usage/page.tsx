import { SettingsLayout, UsageSettings } from "@livepeer/user-app";
import type { Metadata } from "next";

import { me, memberUsage, usage } from "@/lib/api";
import { reading } from "@/lib/page";

export const metadata: Metadata = { title: "Usage" };

export default async function UsagePage() {
  const [{ summary, entries }, { account }] = await reading(Promise.all([usage(), me()]));
  const shared = account.kind === "workspace" && account.member_count > 1;
  // A workspace's owner and admins see everyone's.
  const everyone = shared && account.role !== "member";
  return (
    <SettingsLayout current="/settings/usage">
      <UsageSettings summary={summary} entries={entries} workspace={shared ? { name: account.name, scope: everyone ? "everyone" : "own" } : null} byMember={everyone ? await reading(memberUsage()) : null} />
    </SettingsLayout>
  );
}
