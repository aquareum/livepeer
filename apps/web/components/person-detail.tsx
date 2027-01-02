import { isJustThem } from "@livepeer/api-client";
import { modeOf } from "@livepeer/config";
import { UserDetailView } from "@livepeer/console";
import { notFound } from "next/navigation";

import { ConsoleLink } from "@/components/console";
import { instance } from "@/lib/instance";
import { assignPlanAction, revokePersonApiKeyAction, setUserStatusAction, topUpUserAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { operators } from "@/lib/operators";
import { userRows } from "@/lib/operator/users";
import { consoleListsWorkspaces } from "@/lib/workspaces";

/** Someone who signs in here: a customer where the instance sells, or a teammate where its owner pays. */
export async function PersonDetail({ id, back }: { id: string; back: { href: string; label: string } }) {
  const client = await operatorApi();
  const { provider } = client;
  const config = await instance();
  const selling = modeOf(config) === "merchant";
  const [{ people, unlinked, sources }, keys, apiKeys, plans] = await Promise.all([userRows(client, { only: id }), client.listAccessKeys(), client.listPeopleApiKeys(), provider.plans.listPlans()]);
  const user = [...people, ...unlinked].find((row) => row.id === id);
  if (!user) notFound();
  const onTeam = (await operators().operators()).find((operator) => operator.user_id === id) ?? null;
  const [usage, memberships] = await Promise.all([
    provider.usage.listUsage({ userId: id, limit: 20 }).catch(() => []),
    consoleListsWorkspaces(config) ? provider.workspaces.listForUser(id) : [],
  ]);
  return (
    <UserDetailView
      user={user}
      plans={plans}
      plansSupported={provider.features.plans}
      usage={usage}
      keys={keys.data.filter((key) => key.actor_id === id).map((key) => ({ id: key.key_id, label: key.label, created: key.created_at, revoked: key.revoked_at !== null }))}
      apiKeys={apiKeys.data.filter((key) => key.user_id === id)}
      revokeApiKey={revokePersonApiKeyAction}
      workspaces={memberships.filter(({ workspace }) => !isJustThem(workspace)).map(({ workspace, role }) => ({ id: workspace.id, name: workspace.name, role, status: workspace.status }))}
      selling={selling}
      back={back}
      Link={ConsoleLink}
      setStatus={setUserStatusAction.bind(null, id)}
      team={onTeam}
      assignPlan={assignPlanAction.bind(null, id)}
      topUp={topUpUserAction.bind(null, id)}
      sources={[
        ...sources,
        { name: "listAccessKeys", source: keys.source },
        { name: "listPeopleApiKeys", source: apiKeys.source },
        { name: "usage.listUsage", source: "mock" },
        ...(consoleListsWorkspaces(config) ? [{ name: "workspaces.listForUser", source: "mock" as const }] : []),
      ]}
    />
  );
}
