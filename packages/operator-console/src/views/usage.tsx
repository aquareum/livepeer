import type { CostClass, CostSummary, DataSource } from "@livepeer/api-client";
import type { ReactNode } from "react";

import { count, label, usd } from "../components/format";
import { ConsolePage, GapNote, Panel, Stat } from "../components/parts";
import { Table } from "../components/table";

/** What one person, or one shared account, has spent. */
export interface PersonSpend {
  id: string;
  name: string;
  spent: number | null;
  remaining: number | null;
}

export interface UsageViewProps {
  summary: CostSummary;
  days: number;
  people: PersonSpend[];
  filter: ReactNode;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

type Classes = CostSummary["by_class"] | Partial<CostSummary["by_class"]>;
const fee = (summary: Classes, cls: CostClass) => Number(summary[cls]?.fee_usd ?? 0);
const rows = (summary: Classes) => (["delivered", "failed_after_payment", "uncertain"] as const).reduce((total, cls) => total + (summary[cls]?.row_count ?? 0), 0);
/** Paid with nothing to show for it: work that failed, and work nobody could confirm. */
const failed = (summary: Classes) => fee(summary, "failed_after_payment") + fee(summary, "uncertain");

/** What the instance used and what the network was paid for it. An instance that sells shows `CostsView` instead, with what was earned. */
export function UsageView({ summary, days, people, filter, sources }: UsageViewProps) {
  const spent = fee(summary.by_class, "delivered") + failed(summary.by_class);
  const pending = fee(summary.by_class, "pending");
  const models = Object.entries(summary.by_app)
    .map(([app, classes]) => ({ app, jobs: rows(classes), spent: fee(classes, "delivered") + failed(classes), failed: failed(classes) }))
    .sort((a, b) => b.spent - a.spent);
  return (
    <ConsolePage title="Costs" description={`What everyone ran over the last ${days} days, and what the network was paid for it.`} sources={sources} actions={filter}>
      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Spent" value={usd(spent)} about="What the network was paid for every job that has ended. It is paid when a job starts, so a job that fails still costs money." />
        <Stat label="Jobs" value={count(summary.jobs_with_cost)} />
        <Stat label="Spent on failed jobs" value={usd(failed(summary.by_class))} hint={spent > 0 ? `${Math.round((failed(summary.by_class) / spent) * 100)}% of spend` : undefined} />
      </div>
      {pending > 0 ? <GapNote>{usd(pending)} more is paid for {count(summary.jobs_pending)} {summary.jobs_pending === 1 ? "job" : "jobs"} in progress.</GapNote> : null}
      <Panel title="By model or service" className="mt-6">
        <Table
          caption="Costs by model or service"
          rows={models}
          rowKey={(row) => row.app}
          empty="Nothing was run in this period."
          columns={[
            { key: "app", header: "Model or service", cell: (row) => <span title={row.app}>{label(row.app)}</span> },
            { key: "jobs", header: "Jobs", cell: (row) => count(row.jobs), mono: true, align: "right" },
            { key: "failed", header: "Of which failed", cell: (row) => usd(row.failed), mono: true, align: "right", wide: true },
            { key: "spent", header: "Spent", cell: (row) => usd(row.spent), mono: true, align: "right" },
          ]}
        />
      </Panel>
      <Panel title="By person" description="Since each account was made.">
        <Table
          caption="Costs by person"
          rows={people}
          rowKey={(row) => row.id}
          empty="Nobody has an account yet."
          columns={[
            { key: "name", header: "Person", cell: (row) => row.name },
            { key: "spent", header: "Spent", cell: (row) => (row.spent === null ? "—" : usd(row.spent)), mono: true, align: "right" },
            { key: "left", header: "Left", cell: (row) => (row.remaining === null ? "—" : usd(row.remaining)), mono: true, align: "right" },
          ]}
        />
      </Panel>
    </ConsolePage>
  );
}
