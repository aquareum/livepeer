import type { CostFigures, CostRow, CostSummary, DataSource } from "@livepeer/api-client";
import type { ComponentType, ReactNode } from "react";

import { count, usd } from "../components/format";
import { Amount, ConsolePage, GapNote, ModelName, Stat } from "../components/parts";
import { LinkSwitch } from "../components/link-switch";
import { Table } from "../components/table";

/** What each line of Costs is: a model, a customer, or someone on the team. */
export type CostsBy = "model" | "customer" | "team";

const VIEWS: Record<CostsBy, { label: string; header: string; empty: string }> = {
  model: { label: "Model", header: "Model", empty: "Nothing was run in this period." },
  customer: { label: "Customer", header: "Customer", empty: "No customer ran anything in this period." },
  team: { label: "Team", header: "Person or shared key", empty: "Nobody on the team ran anything in this period." },
};

type CostsLink = ComponentType<{ href: string; className?: string; children: ReactNode; "aria-current"?: "page" | undefined }>;

export interface CostsViewProps {
  summary: Pick<CostSummary, "jobs_with_cost" | "jobs_pending">;
  /** The whole instance's. Where it sells, revenue is its customers' and the cost is everyone's. */
  totals: CostFigures;
  /** Where jobs are sold, what the instance ran for itself: part of the cost, and none of the revenue. */
  own: { spent: number; href: string; /** Accounts of its own that couldn't be read, so are counted as customers'. */ unread: number } | null;
  days: number;
  by: CostsBy;
  /** The views there are, in order, each with its address. */
  views: ReadonlyArray<{ by: CostsBy; href: string }>;
  /** The table of the chosen view, which may still be on its way. */
  children: ReactNode;
  Link: CostsLink;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

const FAILED_JOBS = "/console/jobs?status=failed";

/**
 * What the network was paid over a period, as three figures and one table that the switch above it regroups.
 * Network cost is everything paid for jobs that have ended, failed ones included, so revenue less cost is margin
 * with nothing left over.
 */
export function CostsView({ summary, totals, own, days, by, views, children, Link, sources }: CostsViewProps) {
  const { spent, failed, pending, revenue, margin } = totals;
  const onFailed = failed > 0 ? <Link href={FAILED_JOBS} className="text-destructive underline underline-offset-2">{usd(failed)} on failed jobs</Link> : undefined;
  const jobs = `${count(summary.jobs_with_cost)} ${summary.jobs_with_cost === 1 ? "job" : "jobs"}`;
  const selling = revenue !== null && margin !== null;
  return (
    <ConsolePage
      title="Costs"
      description={selling ? `What customers earned you over the last ${days} days, and what everything run cost.` : `What everyone ran over the last ${days} days, and what the network was paid for it.`}
      sources={sources}
      {...(selling ? { note: "Network cost is the engine's own record. Revenue is that cost at each one's markup; the engine doesn't know what customers were charged." } : {})}
    >
      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {selling ? (
          <>
            <Stat label="Revenue" value={usd(revenue)} hint="estimated from markup" about="What customers' delivered jobs earned: the network's price for each job, times that model's markup. Failed jobs earn nothing." />
            <Stat label="Network cost" value={usd(spent)} hint={onFailed ?? jobs} about="What the network was paid for every job that has ended, your team's included. It is paid when a job starts, so a job that fails still costs money." />
            <Stat label="Margin" value={usd(margin)} hint={revenue > 0 ? `${Math.round((margin / revenue) * 100)}% of revenue` : undefined} tone={margin >= 0 ? "positive" : "negative"} about="Revenue less network cost, your team's included." />
          </>
        ) : (
          <>
            <Stat label="Spent" value={usd(spent)} about="What the network was paid for every job that has ended. It is paid when a job starts, so a job that fails still costs money." />
            <Stat label="Jobs" value={count(summary.jobs_with_cost)} />
            <Stat label="Spent on failed jobs" value={usd(failed)} hint={spent > 0 ? `${Math.round((failed / spent) * 100)}% of spend` : undefined} />
          </>
        )}
      </div>
      {own && own.spent > 0 && by !== "team" ? (
        <GapNote>
          {usd(own.spent)} of the network cost is your team and shared keys, which earn nothing. <Link href={own.href} className="underline underline-offset-2">See it by person</Link>.
        </GapNote>
      ) : null}
      {own && own.unread > 0 ? <GapNote>Some accounts couldn’t be read ({own.unread}), so these figures may be off.</GapNote> : null}
      {pending > 0 ? (
        <GapNote>
          {usd(pending)} more is paid for {count(summary.jobs_pending)} {summary.jobs_pending === 1 ? "job" : "jobs"} in progress. It's counted when {summary.jobs_pending === 1 ? "the job ends" : "they end"}.
        </GapNote>
      ) : null}
      <section className="mt-6">
        <div className="mb-3 flex">
          <LinkSwitch name="Costs by" value={by} options={views.map((view) => ({ value: view.by, label: VIEWS[view.by].label, href: view.href }))} Link={Link} />
        </div>
        {children}
      </section>
    </ConsolePage>
  );
}

export interface CostsTableProps {
  by: CostsBy;
  /** Most spent first. */
  rows: ReadonlyArray<CostRow>;
  selling: boolean;
  /** What a line opens, by its id: a customer's own page, or the jobs behind it. */
  hrefOf: (id: string) => string;
  /** What the table leaves out, if anything. */
  note?: string | undefined;
  Link: CostsLink;
}

/** Costs by one thing or another, in the same columns each time, so that a switch regroups the same money. */
export function CostsTable({ by, rows, selling, hrefOf, note, Link }: CostsTableProps) {
  const { label, header, empty } = VIEWS[by];
  return (
    <>
      <Table
        caption={`Costs by ${label.toLowerCase()}`}
        rows={rows}
        rowKey={(row) => row.id}
        empty={empty}
        columns={[
          { key: "name", header, cell: (row) => {
            const link = <Link href={hrefOf(row.id)} className="text-foreground underline-offset-2 hover:underline">{row.name}</Link>;
            return by === "model" ? <ModelName app={row.id}>{link}</ModelName> : link;
          } },
          { key: "jobs", header: "Jobs", cell: (row) => count(row.jobs), mono: true, align: "right", wide: selling },
          ...(selling ? [{ key: "revenue", header: "Revenue", cell: (row: CostRow) => <Amount value={row.revenue} />, mono: true, align: "right" as const, wide: true }] : []),
          { key: "spent", header: selling ? "Network cost" : "Spent", cell: (row) => <Amount value={row.spent} />, mono: true, align: "right" },
          { key: "failed", header: "Of which failed", cell: (row) => <Amount value={row.failed} />, mono: true, align: "right", wide: true },
          ...(selling ? [{ key: "margin", header: "Margin", cell: (row: CostRow) => <Amount value={row.margin} />, mono: true, align: "right" as const }] : []),
        ]}
      />
      {note ? <GapNote className="mt-3">{note}</GapNote> : null}
    </>
  );
}

/** The table on its way, at the height its first rows will have. */
export function CostsTableLoading({ by }: { by: CostsBy }) {
  return (
    <div role="status" aria-label={`Costs by ${VIEWS[by].label.toLowerCase()} are loading`} className="divide-y divide-hairline rounded-card border border-hairline bg-card">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} aria-hidden className="flex h-10 items-center justify-between gap-6 px-4">
          <span className="h-3 w-32 animate-pulse rounded-[3px] bg-foreground/[0.08]" />
          <span className="h-3 w-20 animate-pulse rounded-[3px] bg-foreground/[0.06]" />
        </div>
      ))}
    </div>
  );
}
