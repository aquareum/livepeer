import { adminOpenToAll, modeOf } from "@livepeer/config";
import { OwnJobsView, ScopeFilter, scopeFrom } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ConsoleJobs, ConsoleLink } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { api } from "@/lib/api";
import { instance } from "@/lib/instance";
import { cancelJobAction, readJobDetailAction, retryJobAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { matchesJob } from "@/lib/operator/job-search";
import { actorNames } from "@/lib/operator/names";
import { adminViewer, scopeFor } from "@/lib/operator/standing";

export const metadata: Metadata = { title: "Jobs" };

/** How many jobs the page shows. Any that haven't ended are shown too, however many newer ones there are. */
const SHOWN = 100;
/** The most the engine lists. */
const WINDOW = 500;

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ status?: string | string[]; whose?: string | string[]; q?: string | string[] }> }) {
  const { status, whose, q } = await searchParams;
  const { role } = await adminViewer();
  const scope = scopeFor(scopeFrom(whose), role);
  const filter = role ? <ScopeFilter scope={scope} href={ADMIN_PATHS.jobs} Link={ConsoleLink} /> : null;
  if (scope === "mine") {
    const own = await (await api()).listJobs(SHOWN);
    return <OwnJobsView jobs={own.data} filter={filter} sources={[{ name: "listJobs", source: own.source }]} />;
  }
  const search = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 100) ?? "";
  const client = await operatorApi();
  const config = await instance();
  const [jobs, uncertain, actors, workspaces, customers] = await Promise.all([
    client.listJobs(WINDOW),
    client.listUncertainJobs().catch(() => null),
    client.listActors(),
    client.provider.features.workspaces ? client.provider.workspaces.list() : [],
    client.provider.features.customers ? client.provider.customers.list() : [],
  ]);
  const names = await actorNames(client, actors.data);
  const found = jobs.data.filter((job) => matchesJob(job, search, names[job.actor_id]));
  const listed = found.filter((job, index) => index < SHOWN || job.state === "queued" || job.state === "running");
  // Not waited for: each is a read of its own, and the list is worth having first.
  const costs = client.listJobCosts(listed.filter((job) => job.attempts.length > 0 && job.state !== "queued" && job.state !== "running").map((job) => job.id)).then(({ data }) => data, () => ({}));
  const shared = new Set(workspaces.map((workspace) => workspace.id));
  const people = adminOpenToAll(config) ? ADMIN_PATHS.team : ADMIN_PATHS.customers;
  const pageOf = (id: string, page: string) => [id, `${page}/${encodeURIComponent(id)}`] as const;
  return (
    <ConsoleJobs
      jobs={listed}
      more={found.length > listed.length}
      costs={costs}
      selling={modeOf(config) === "merchant"}
      search={search}
      uncertain={uncertain?.data.filter(({ job }) => matchesJob(job, search, names[job.actor_id])) ?? null}
      names={names}
      accounts={Object.fromEntries([...actors.data.map(({ actor_id: id }) => pageOf(id, shared.has(id) ? ADMIN_PATHS.workspaces : people)), ...customers.map(({ id }) => pageOf(id, ADMIN_PATHS.customers))])}
      readDetail={readJobDetailAction}
      cancel={cancelJobAction}
      retry={retryJobAction}
      status={typeof status === "string" ? status : undefined}
      filter={filter}
      sources={[
        { name: "listJobs", source: jobs.source },
        { name: "listJobCosts", source: jobs.source },
        ...(uncertain ? [{ name: "listUncertainJobs", source: uncertain.source }] : []),
        { name: "getJobDetail", source: jobs.source },
        { name: "cancelJob", source: jobs.source },
        { name: "retryJob", source: "mock" },
      ]}
    />
  );
}
