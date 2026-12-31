import type { CostFigures, CostRow, CostSummary, DataSource } from "@livepeer/api-client";
import { cn } from "@livepeer/ui";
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
  /** What a line opens: a customer's own page, or the jobs behind it. Null for nothing. */
  hrefOf: (row: CostRow) => string | null;
  /** What the table leaves out, if anything. */
  note?: string | undefined;
  Link: CostsLink;
}

/** What a line earned. An app charges its own customers, so theirs has none to say. */
const Earned = ({ value }: { value: number | null }) => (value === null ? <span className="text-subtle-foreground">—</span> : <Amount value={value} />);

/** Where the customers will be, before an app has named one: how it does. */
export function NameYourCustomers() {
  return (
    <div className="flex flex-col items-center rounded-card border border-dashed border-input px-6 py-14 text-center">
      <h2 className="text-lead font-semibold text-foreground">See what each customer costs</h2>
      <p className="mt-1.5 max-w-[440px] text-body text-muted-foreground">Have your app add its own ID for the customer to each request it sends with a shared key. Each one then has a line here.</p>
      <code className="mt-5 max-w-full overflow-x-auto whitespace-nowrap rounded-media bg-muted px-4 py-2.5 font-mono text-[12.5px] text-foreground">&quot;customer&quot;: &quot;acct_2041&quot;</code>
      <p className="mt-3 text-[12px] text-muted-foreground">In OpenAI’s format it is <span className="font-mono">user</span>. In fal’s, the header <span className="whitespace-nowrap font-mono">x-customer-id</span>.</p>
    </div>
  );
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
            const href = hrefOf(row);
            const link = href === null ? <span className="text-muted-foreground">{row.name}</span> : <Link href={href} className={cn("text-foreground underline-offset-2 hover:underline", row.through && "break-all font-mono text-[12.5px]")}>{row.name}</Link>;
            // On a phone there is room for one figure a line, so the rest of a line that sells is under its name.
            const line = selling ? <>{link}<span className="block text-[12px] tabular-nums text-subtle-foreground md:hidden">{count(row.jobs)} {row.jobs === 1 ? "job" : "jobs"}, <Amount value={row.spent} /> cost</span></> : link;
            const name = row.through ? <>{line}<span className="block text-[12px] text-subtle-foreground md:hidden">{row.through.app}</span></> : line;
            return by === "model" ? <ModelName app={row.id}>{name}</ModelName> : name;
          } },
          ...(rows.some((row) => row.through) ? [{ key: "key", header: "Shared key", sort: (row: CostRow) => row.through?.app ?? "", cell: (row: CostRow) => <span className="text-muted-foreground">{row.through?.app}</span>, wide: true }] : []),
          { key: "jobs", header: "Jobs", sort: (row) => row.jobs, cell: (row) => count(row.jobs), mono: true, align: "right", wide: selling },
          ...(selling ? [{ key: "revenue", header: "Revenue", sort: (row: CostRow) => row.revenue, cell: (row: CostRow) => <Earned value={row.revenue} />, mono: true, align: "right" as const, wide: true }] : []),
          { key: "spent", header: selling ? "Cost" : "Spent", sort: (row) => row.spent, cell: (row) => <Amount value={row.spent} />, mono: true, align: "right", wide: selling },
          { key: "failed", header: "Failed", sort: (row) => row.failed, cell: (row) => <Amount value={row.failed} />, mono: true, align: "right", wide: true },
          ...(selling ? [{ key: "margin", header: "Margin", sort: (row: CostRow) => row.margin, cell: (row: CostRow) => <span className="text-foreground"><Earned value={row.margin} /></span>, mono: true, align: "right" as const }] : []),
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
