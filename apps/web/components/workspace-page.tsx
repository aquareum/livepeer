import { WorkspaceDetailView } from "@livepeer/console";
import { notFound } from "next/navigation";

import { ConsoleLink } from "@/components/console";
import { addToWorkspaceAction, assignWorkspacePlanAction, removeFromWorkspaceAction, setMemberLimitAction, setWorkspaceStatusAction, topUpWorkspaceAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { companyWorkspace } from "@/lib/workspaces";

/** One workspace: a customer's, or one of the company's own. */
export async function WorkspacePage({ id }: { id: string }) {
  const client = await operatorApi();
  const { provider } = client;
  const [workspace, keys, plans, usage] = await Promise.all([
    client.getWorkspace(id),
    client.listAccessKeys(),
    provider.plans.listPlans(),
    provider.usage.listUsage({ userId: id, limit: 20 }).catch(() => []),
  ]);
  if (!workspace.data) notFound();
  // Everyone on the Team is in the first of the company's, so there is nobody to add to it.
  const first = await companyWorkspace();
  const team = workspace.data.paid_by === "instance" && first && first.id !== id ? ((await client.getWorkspace(first.id)).data?.members ?? []) : null;
  // In the company's, a key is the person's who made it. In a customer's it is the workspace's.
  const people = workspace.data.paid_by === "instance" ? (await client.listPeopleApiKeys(id)).data.map((key) => ({ id: key.id, label: key.label, created: key.created_at, revoked: key.status === "revoked" })) : [];
  return (
    <WorkspaceDetailView
      workspace={workspace.data}
      plans={plans}
      plansSupported={provider.features.plans}
      usage={usage}
      // A workspace is one account on the engine, so its keys are that account's.
      keys={[...people, ...keys.data.filter((key) => key.actor_id === id).map((key) => ({ id: key.key_id, label: key.label, created: key.created_at, revoked: key.revoked_at !== null }))]}
      Link={ConsoleLink}
      people={team && { addable: team.filter((person) => !workspace.data!.members.some((member) => member.user_id === person.user_id)).map((person) => ({ id: person.user_id, name: person.name })), add: addToWorkspaceAction.bind(null, id), remove: removeFromWorkspaceAction.bind(null, id) }}
      setLimit={workspace.data.paid_by === "instance" ? setMemberLimitAction.bind(null, id) : null}
      setStatus={setWorkspaceStatusAction.bind(null, id)}
      assignPlan={assignWorkspacePlanAction.bind(null, id)}
      topUp={topUpWorkspaceAction.bind(null, id)}
      sources={[
        { name: "getWorkspace", source: workspace.source },
        { name: "listAccessKeys", source: keys.source },
        { name: "usage.listUsage", source: "mock" },
      ]}
    />
  );
}
