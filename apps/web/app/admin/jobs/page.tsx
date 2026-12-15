import { JobsView, OwnJobsView, ScopeFilter, scopeFrom } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { api } from "@/lib/api";
import { cancelJobAction, readJobDetailAction, retryJobAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { actorNames } from "@/lib/operator/names";
import { adminViewer, scopeFor } from "@/lib/operator/standing";

export const metadata: Metadata = { title: "Jobs" };

/** How many jobs the page shows. Any that haven't ended are shown too, however many newer ones there are. */
const SHOWN = 100;
/** The most the engine lists. */
const WINDOW = 500;

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ status?: string | string[]; whose?: string | string[] }> }) {
  const { status, whose } = await searchParams;
  const { role } = await adminViewer();
  const scope = scopeFor(scopeFrom(whose), role);
  const filter = role ? <ScopeFilter scope={scope} href={ADMIN_PATHS.jobs} Link={ConsoleLink} /> : null;
  if (scope === "mine") {
    const own = await (await api()).listJobs(SHOWN);
    return <OwnJobsView jobs={own.data} filter={filter} sources={[{ name: "listJobs", source: own.source }]} />;
  }
  const client = await operatorApi();
  const [jobs, uncertain, actors, workspaces] = await Promise.all([
    client.listJobs(WINDOW),
    client.listUncertainJobs().catch(() => null),
    client.listActors(),
    client.provider.features.workspaces ? client.provider.workspaces.list() : [],
  ]);
  const shared = new Set(workspaces.map((workspace) => workspace.id));
  return (
    <JobsView
      jobs={jobs.data.filter((job, index) => index < SHOWN || job.state === "queued" || job.state === "running")}
      uncertain={uncertain?.data ?? null}
      names={await actorNames(client, actors.data)}
      accounts={Object.fromEntries(actors.data.map(({ actor_id: id }) => [id, `/admin/${shared.has(id) ? "workspaces" : "customers"}/${encodeURIComponent(id)}`]))}
      readDetail={readJobDetailAction}
      cancel={cancelJobAction}
      retry={retryJobAction}
      status={typeof status === "string" ? status : undefined}
      filter={filter}
      Link={ConsoleLink}
      sources={[
        { name: "listJobs", source: jobs.source },
        ...(uncertain ? [{ name: "listUncertainJobs", source: uncertain.source }] : []),
        { name: "getJobDetail", source: jobs.source },
        { name: "cancelJob", source: jobs.source },
        { name: "retryJob", source: "mock" },
      ]}
    />
  );
}
