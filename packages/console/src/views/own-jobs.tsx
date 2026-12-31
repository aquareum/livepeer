import type { DataSource, OwnJob } from "@livepeer/api-client";
import { Badge } from "@livepeer/ui";
import type { ReactNode } from "react";

import { label, moment, span } from "../components/format";
import { Amount, ConsolePage, Done, ModelName } from "../components/parts";
import { DownloadButton } from "../components/download-button";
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
const cost = (job: OwnJob): ReactNode => (job.cost_usd === null ? "not final yet" : Number(job.cost_usd) === 0 ? "nothing" : <Amount value={job.cost_usd} />);

/** A person's own jobs, with what each one cost. */
export function OwnJobsTable({ jobs }: { jobs: OwnJob[] }) {
  return (
    <Table
      caption="Your jobs"
      rows={jobs}
      rowKey={(job) => job.id}
      empty="You haven't run anything yet. Jobs run with your keys appear here."
      columns={[
        { key: "app", header: "Model", sort: (job) => label(job.app), cell: (job) => <ModelName app={job.app} /> },
        { key: "state", header: "Status", sort: (job) => STATE[job.state].name, cell: (job) => job.state === "succeeded" ? <Done>{STATE.succeeded.name}</Done> : <Badge tone={STATE[job.state].tone} className="whitespace-nowrap">{STATE[job.state].name}</Badge> },
        { key: "ran", header: "Ran", sort: (job) => (job.started_at && job.completed_at ? Date.parse(job.completed_at) - Date.parse(job.started_at) : null), cell: (job) => ran(job), mono: true, align: "right", wide: true },
        { key: "cost", header: "Cost", sort: (job) => (job.cost_usd === null ? null : Number(job.cost_usd)), cell: (job) => cost(job), mono: true, align: "right" },
        { key: "when", header: "Asked for", sort: (job) => moment(job.created_at), cell: (job) => <When at={job.created_at} />, mono: true, align: "right", wide: true },
      ]}
    />
  );
}

export function OwnJobsView({ jobs, download, sources }: { jobs: OwnJob[]; /** Where all of them are as a spreadsheet. */ download: string; sources: ReadonlyArray<{ name: string; source: DataSource }> }) {
  return (
    <ConsolePage title="Jobs" description="What you've run, newest first, and what each one cost." actions={jobs.length > 0 ? <DownloadButton href={download} what="your jobs" /> : null} sources={sources}>
      <OwnJobsTable jobs={jobs} />
    </ConsolePage>
  );
}
