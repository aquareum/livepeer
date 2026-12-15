import type { DataSource, OwnJob } from "@livepeer/api-client";
import { Badge } from "@livepeer/ui";
import type { ReactNode } from "react";

import { label, span, usd } from "../components/format";
import { ConsolePage } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";

const STATE: Record<OwnJob["state"], { name: string; tone: "neutral" | "live" | "warn" }> = {
  queued: { name: "waiting", tone: "neutral" },
  running: { name: "running", tone: "live" },
  succeeded: { name: "succeeded", tone: "neutral" },
  failed: { name: "failed", tone: "warn" },
  uncertain: { name: "outcome not known", tone: "warn" },
  cancelled: { name: "cancelled", tone: "neutral" },
};

const ran = (job: OwnJob): string => (job.started_at && job.completed_at ? span(Math.max(0, Date.parse(job.completed_at) - Date.parse(job.started_at))) : "—");
const cost = (job: OwnJob): string => (job.cost_usd === null ? "not final yet" : Number(job.cost_usd) === 0 ? "nothing" : usd(job.cost_usd, 3));

/** A person's own jobs, with what each one cost. */
export function OwnJobsTable({ jobs }: { jobs: OwnJob[] }) {
  return (
    <Table
      caption="Your jobs"
      rows={jobs}
      rowKey={(job) => job.id}
      empty="You haven't run anything yet. Jobs run with your keys appear here."
      columns={[
        { key: "app", header: "Model or service", cell: (job) => label(job.app) },
        { key: "state", header: "Status", cell: (job) => <Badge tone={STATE[job.state].tone} className="whitespace-nowrap">{STATE[job.state].name}</Badge> },
        { key: "ran", header: "Ran", cell: (job) => ran(job), mono: true, align: "right", wide: true },
        { key: "cost", header: "Cost", cell: (job) => cost(job), mono: true, align: "right" },
        { key: "when", header: "Asked for", cell: (job) => <When at={job.created_at} />, mono: true, align: "right", wide: true },
      ]}
    />
  );
}

export function OwnJobsView({ jobs, filter, sources }: { jobs: OwnJob[]; filter?: ReactNode; sources: ReadonlyArray<{ name: string; source: DataSource }> }) {
  return (
    <ConsolePage title="Jobs" description="What you've run, newest first, and what each one cost." sources={sources} actions={filter}>
      <OwnJobsTable jobs={jobs} />
    </ConsolePage>
  );
}
