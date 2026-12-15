import type { CostClass, CostSummary, DataSource } from "@livepeer/api-client";
import type { ComponentType, ReactNode } from "react";

import { count, label, usd } from "../components/format";
import { ConsolePage, GapNote, Panel, Stat } from "../components/parts";
import { SpentBy, type Spender } from "../components/spent-by";
import { Table } from "../components/table";

export interface CostsViewProps {
  summary: CostSummary;
  days: number;
  /** Markup applied per app, and the default. */
  markup: { default: number; perApp: Record<string, number> };
  customers: Spender[];
  /** The team, where its members aren't customers. */
  people: Spender[] | null;
  /** Whose costs, for someone who may ask for either. */
  filter: ReactNode;
  Link: ComponentType<{ href: string; className?: string; children: ReactNode }>;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

type Classes = CostSummary["by_class"] | Partial<CostSummary["by_class"]>;

const fee = (summary: Classes, cls: CostClass) => Number(summary[cls]?.fee_usd ?? 0);
/** Paid to the network with nothing to show for it: work that failed, and work nobody could confirm. */
const failedFee = (summary: Classes) => fee(summary, "failed_after_payment") + fee(summary, "uncertain");

/**
 * The page reads as revenue, less cost, is margin. Network cost is everything paid for jobs that have ended,
 * failed ones included, so the three figures add up with nothing left over; what failed is called out under it.
 */
export function CostsView({ summary, days, markup, customers, people, filter, Link, sources }: CostsViewProps) {
  const rows = Object.entries(summary.by_app)
    .map(([app, classes]) => {
      const delivered = fee(classes, "delivered");
      const failed = failedFee(classes);
      const rate = markup.perApp[app] ?? markup.default;
      return { app, rate, revenue: delivered * rate, cost: delivered + failed, failed, pending: fee(classes, "pending"), margin: delivered * rate - delivered - failed };
    })
    .sort((a, b) => b.revenue - a.revenue);
  const failed = failedFee(summary.by_class);
  const cost = fee(summary.by_class, "delivered") + failed;
  const revenue = rows.reduce((total, row) => total + row.revenue, 0);
  const margin = revenue - cost;
  const pending = fee(summary.by_class, "pending");

  return (
    <ConsolePage title="Costs" description={`What jobs earned against what the network was paid for them, over the last ${days} days.`} sources={sources} actions={filter} note="Network cost is the engine's own record. Revenue is that cost at each one's markup; the engine doesn't know what customers were charged.">
      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat
          label="Revenue"
          value={usd(revenue)}
          hint="estimated from markup"
          about="What delivered jobs earned: the network's price for each job, times that model or service's markup. Failed jobs earn nothing."
        />
        <Stat
          label="Network cost"
          value={usd(cost)}
          hint={failed > 0 ? <Link href="/admin/jobs?whose=everyone&status=failed" className="text-destructive underline underline-offset-2">{usd(failed)} on failed jobs</Link> : `${count(summary.jobs_with_cost)} ${summary.jobs_with_cost === 1 ? "job" : "jobs"}`}
          about="What the network was paid for every job that has ended. It is paid when a job starts, so a job that fails still costs money."
        />
        <Stat
          label="Margin"
          value={usd(margin)}
          hint={revenue > 0 ? `${Math.round((margin / revenue) * 100)}% of revenue` : undefined}
          tone={margin >= 0 ? "positive" : "negative"}
          about="Revenue less network cost."
        />
      </div>
      {pending > 0 ? (
        <GapNote>
          {usd(pending)} more is paid for {count(summary.jobs_pending)} {summary.jobs_pending === 1 ? "job" : "jobs"} in progress. It joins network cost when {summary.jobs_pending === 1 ? "the job ends" : "they end"}.
        </GapNote>
      ) : null}
      <Panel title="By model or service" className="mt-6">
        <Table
          caption="Costs by model or service"
          rows={rows}
          rowKey={(row) => row.app}
          empty="No costs in this period."
          columns={[
            { key: "app", header: "Model or service", cell: (row) => <span title={row.app}>{label(row.app)}</span> },
            { key: "rate", header: "Markup", cell: (row) => `${row.rate.toFixed(2)}×`, mono: true, align: "right", wide: true },
            { key: "revenue", header: "Revenue", cell: (row) => usd(row.revenue), mono: true, align: "right" },
            { key: "cost", header: "Network cost", cell: (row) => usd(row.cost), mono: true, align: "right" },
            { key: "failed", header: "Of which failed", cell: (row) => usd(row.failed), mono: true, align: "right", wide: true },
            { key: "pending", header: "In progress", cell: (row) => usd(row.pending), mono: true, align: "right", wide: true },
            { key: "margin", header: "Margin", cell: (row) => usd(row.margin), mono: true, align: "right" },
          ]}
        />
      </Panel>
      <SpentBy title="By customer" header="Customer" spenders={customers} empty="No customers yet." all={{ href: "/admin/customers", label: "All customers" }} Link={Link} />
      {people ? <SpentBy title="By person" header="Person" spenders={people} empty="Nobody has an account yet." all={{ href: "/admin/team", label: "Team" }} Link={Link} /> : null}
    </ConsolePage>
  );
}
