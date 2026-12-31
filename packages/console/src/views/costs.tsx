import type { CostFigures, CostRow, CostSummary, DataSource } from "@livepeer/api-client";
import type { ComponentType, ReactNode } from "react";

import { DownloadButton } from "../components/download-button";
import { count, usd } from "../components/format";
import { Amount, ConsolePage, GapNote, ModelName } from "../components/parts";
import { MoneyFigures } from "../components/money-card";
import { LinkSwitch } from "../components/link-switch";
import { Table } from "../components/table";

/** What each line of Costs is: a model, a customer, or someone on the team. */
export type CostsBy = "model" | "customer" | "team";

export const VIEWS: Record<CostsBy, { label: string; header: string; empty: string }> = {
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
  ranges: ReactNode;
  /** Where the table is as a spreadsheet. */
  download: string;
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
 * What the network was paid over a period, as figures and one list that the switch above it regroups.
 * Network cost is everything paid for jobs that have ended, failed ones included, so revenue less cost is margin
 * with nothing left over.
 */
export function CostsView({ summary, totals, own, ranges, download, by, views, children, Link, sources }: CostsViewProps) {
  const { spent, failed, pending, revenue, margin } = totals;
  const jobs = `${count(summary.jobs_with_cost)} ${summary.jobs_with_cost === 1 ? "job" : "jobs"}`;
  const selling = revenue !== null && margin !== null;
  return (
    <ConsolePage
      ask={["Who spent the most this week?", "Which models cost the most this month?"]}
      title="Costs"
      sources={sources}
      actions={<>{ranges}{summary.jobs_with_cost > 0 ? <DownloadButton href={download} what={`costs by ${VIEWS[by].label.toLowerCase()}`} /> : null}</>}
      {...(selling ? { note: "Network cost is the engine's own record. Revenue is that cost at each one's markup; the engine doesn't know what customers were charged." } : {})}
    >
      <MoneyFigures
        figures={
          selling
            ? [
                { id: "margin", label: "Margin", value: margin },
                { id: "revenue", label: <><span className="@[560px]:hidden">Est. revenue</span><span className="@max-[560px]:hidden">Estimated revenue</span></>, value: revenue },
                { id: "cost", label: "Network cost", value: spent },
              ]
            : [
                { id: "spent", label: "Spent", value: spent },
                { id: "failed", label: <Link href={FAILED_JOBS} className="underline-offset-2 hover:text-foreground hover:underline">On failed jobs</Link>, value: failed },
                { id: "pending", label: "In progress", value: pending },
              ]
        }
      />
      {own && own.unread > 0 ? <GapNote className="mt-3">Some accounts couldn’t be read ({own.unread}), so these figures may be off.</GapNote> : null}
      <section className="mt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <LinkSwitch name="Costs by" value={by} options={views.map((view) => ({ value: view.by, label: VIEWS[view.by].label, href: view.href }))} Link={Link} />
          <p className="text-[13px] text-muted-foreground">{jobs}{selling && failed > 0 ? <>, <Link href={FAILED_JOBS} className="underline-offset-2 hover:text-foreground hover:underline">{usd(failed)} on failed ones</Link></> : null}{selling && pending > 0 ? `, ${usd(pending)} still in progress` : null}{own && own.spent >= 0.01 ? <>, <Link href={own.href} className="underline-offset-2 hover:text-foreground hover:underline">{usd(own.spent)} by your team</Link></> : null}</p>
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
        sorted={{ key: "spent", descending: true }}
        columns={[
          { key: "name", header, sort: (row) => row.name, cell: (row) => {
            const link = <Link href={hrefOf(row.id)} className="text-foreground underline-offset-2 hover:underline">{row.name}</Link>;
            // On a phone there is room for one figure a line, so the rest of a line that sells is under its name.
            const name = selling ? <>{link}<span className="block text-[12px] tabular-nums text-subtle-foreground md:hidden">{count(row.jobs)} {row.jobs === 1 ? "job" : "jobs"}, <Amount value={row.spent} /> cost</span></> : link;
            return by === "model" ? <ModelName app={row.id}>{name}</ModelName> : name;
          } },
          { key: "jobs", header: "Jobs", sort: (row) => row.jobs, cell: (row) => count(row.jobs), mono: true, align: "right", wide: selling },
          ...(selling ? [{ key: "revenue", header: "Revenue", sort: (row: CostRow) => row.revenue, cell: (row: CostRow) => <Amount value={row.revenue} />, mono: true, align: "right" as const, wide: true }] : []),
          { key: "spent", header: selling ? "Cost" : "Spent", sort: (row) => row.spent, cell: (row) => <Amount value={row.spent} />, mono: true, align: "right", wide: selling },
          { key: "failed", header: "Failed", sort: (row) => row.failed, cell: (row) => <Amount value={row.failed} />, mono: true, align: "right", wide: true },
          ...(selling ? [{ key: "margin", header: "Margin", sort: (row: CostRow) => row.margin, cell: (row: CostRow) => <span className="text-foreground"><Amount value={row.margin} /></span>, mono: true, align: "right" as const }] : []),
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
