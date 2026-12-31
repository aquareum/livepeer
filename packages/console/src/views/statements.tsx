import { monthWindow, type DataSource, type Statement, type StatementLine, type StatementMonth } from "@livepeer/api-client";
import { Button } from "@livepeer/ui";
import { Download } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { DownloadButton } from "../components/download-button";
import { EthMark } from "../components/eth-mark";
import { count } from "../components/format";
import { Nothing } from "../components/nothing";
import { ConsolePage, GapNote, ModelName, Panel } from "../components/parts";
import { dayName, lastDay, money, monthName, statementNotes } from "../components/statement-words";
import { Table } from "../components/table";

type PageLink = ComponentType<{ href: string; className?: string; children: ReactNode }>;
type Sources = ReadonlyArray<{ name: string; source: DataSource }>;

const QUIET = "text-subtle-foreground";
const Unknown = () => <span className={QUIET} title="Not recorded by date yet">—</span>;
const Money = ({ cents }: { cents: number | null }) => (cents === null ? <Unknown /> : cents === 0 ? <span className={QUIET}>{money(0)}</span> : <>{money(cents)}</>);

export interface StatementsViewProps {
  /** Newest first. */
  months: ReadonlyArray<StatementMonth>;
  /** Where the months before these are, if there are any. */
  earlier: string | null;
  /** When the first one comes, where there is none yet: "January 1". */
  next: string;
  hrefOf: (month: string) => string;
  pdfOf: (month: string) => string;
  Link: PageLink;
  sources: Sources;
}

/** A line for every month there has been, each with a statement once it has ended. */
export function StatementsView({ months, earlier, next, hrefOf, pdfOf, Link, sources }: StatementsViewProps) {
  return (
    <ConsolePage title="Statements" description="What you added, spent and had left each month, to keep or send to your accountant." sources={sources}>
      {months.length === 0 ? (
        <Nothing ahead title={`Your first statement comes on ${next}`}>Each month gets one once it has ended. Until then, Costs shows what you are spending.</Nothing>
      ) : (
        <>
          <Table
            caption="Statements by month"
            rows={months}
            rowKey={(row) => row.month}
            empty=""
            columns={[
              { key: "month", header: "Month", cell: (row) => <span className="flex flex-wrap items-baseline gap-x-2.5"><Link href={hrefOf(row.month)} className="text-foreground underline-offset-2 hover:underline">{monthName(row.month)}</Link>{row.open ? <span className={`text-[12px] ${QUIET}`}>so far</span> : null}</span> },
              { key: "added", header: "Added", cell: (row) => <Money cents={row.added_cents} />, mono: true, align: "right", wide: true },
              { key: "spent", header: "Spent", cell: (row) => <span className="text-foreground">{money(row.spent_cents)}</span>, mono: true, align: "right" },
              { key: "left", header: "Left", cell: (row) => <Money cents={row.left_cents} />, mono: true, align: "right", wide: true },
              { key: "file", header: "PDF", align: "right", cell: (row) => (row.open ? <span className={`whitespace-nowrap text-[12px] ${QUIET}`}>{dayName((monthWindow(row.month)?.end ?? new Date()).toISOString())}</span> : <a href={pdfOf(row.month)} download aria-label={`Download ${monthName(row.month)} as a PDF`} className="-my-1.5 -mr-2 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"><Download aria-hidden className="size-4" strokeWidth={1.75} /></a>) },
            ]}
          />
          {earlier ? <p className="mt-4 text-center"><Link href={earlier} className="text-[13px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Show earlier months</Link></p> : null}
        </>
      )}
    </ConsolePage>
  );
}

function Figure({ label, cents, sign }: { label: string; cents: number; sign?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 py-2 @[640px]:block @[640px]:py-0">
      <p className="text-[13px] leading-5 text-muted-foreground">{label}</p>
      <p className="whitespace-nowrap text-[17px] font-semibold tabular-nums tracking-[-0.02em] @[640px]:mt-0.5 @[640px]:text-[22px] @[640px]:leading-9 @[860px]:text-[24px]">{sign ? <span aria-hidden className="mr-1 font-normal text-subtle-foreground">{sign}</span> : null}{money(cents)}</p>
    </div>
  );
}

function Spending({ title, header, lines, total, models = false }: { title: string; header: string; lines: ReadonlyArray<StatementLine>; total: { jobs: number; cents: number }; models?: boolean }) {
  return (
    <Panel title={title} className="mb-0 min-w-0">
      <Table
        caption={title}
        rows={lines.length === 0 ? [] : [...lines, { id: "total", name: "Total", ...total }]}
        rowKey={(row) => row.id || "rest"}
        empty="Nothing was run this month."
        columns={[
          { key: "name", header, cell: (row) => (row.id === "total" ? <span className="font-medium text-foreground">{row.name}</span> : models && row.id ? <ModelName app={row.id}>{row.name}</ModelName> : row.name) },
          { key: "jobs", header: "Jobs", cell: (row) => count(row.jobs), mono: true, align: "right" },
          { key: "spent", header: "Spent", cell: (row) => <span className={row.id === "total" ? "font-medium text-foreground" : ""}>{money(row.cents)}</span>, mono: true, align: "right" },
        ]}
      />
    </Panel>
  );
}

export interface StatementViewProps {
  statement: Statement;
  /** Its files. Null for a month under way. */
  files: { pdf: string; spreadsheet: string } | null;
  sources: Sources;
}

/** One month: what there was, what came in, what went out and what was left, then where it went. */
export function StatementView({ statement: it, files, sources }: StatementViewProps) {
  const figures = [
    ...(it.start_cents === null ? [] : [{ label: "At the start", cents: it.start_cents }]),
    ...(it.added_cents === null ? [] : [{ label: "Added", cents: it.added_cents, sign: "+" }]),
    { label: "Spent", cents: it.spent_cents, ...(it.start_cents === null ? {} : { sign: "−" }) },
    ...(it.left_cents === null ? [] : [{ label: it.open ? "Left now" : "Left at the end", cents: it.left_cents, ...(it.start_cents === null ? {} : { sign: "=" }) }]),
  ];
  const total = { jobs: it.jobs, cents: it.spent_cents };
  const notes = statementNotes(it);
  return (
    <ConsolePage
      title={monthName(it.month)}
      description={`${dayName(it.starts_at)} to ${files ? new Date(lastDay(it)).getUTCDate() : "now"}, in UTC.${files ? "" : ` The statement is ready on ${dayName(it.ends_at)}.`}`}
      sources={sources}
      actions={files ? (
        <>
          <DownloadButton href={files.spreadsheet} what={monthName(it.month)} label="Spreadsheet" />
          <Button size="sm" variant="primary" asChild><a href={files.pdf} download><Download aria-hidden />PDF</a></Button>
        </>
      ) : undefined}
    >
      <div className="@container mb-6 rounded-card border border-hairline bg-card py-2 @[640px]/page:py-4">
        <div className="grid @[640px]:auto-cols-fr @[640px]:grid-flow-col @[640px]:px-1">{figures.map((figure) => <Figure key={figure.label} {...figure} />)}</div>
      </div>
      {it.added_cents === null ? null : (
        <Panel title="Money added">
          <Table
            caption="Money added"
            rows={it.additions}
            rowKey={(row) => row.at}
            empty="Nothing was added this month."
            columns={[
              { key: "day", header: "Date", cell: (row) => dayName(row.at) },
              { key: "with", header: "Paid with", cell: (row) => (row.eth ? <span className="inline-flex items-center gap-1.5 tabular-nums"><EthMark inline className="h-3.5" />{row.eth} ETH</span> : <span className={QUIET}>Not recorded</span>) },
              { key: "amount", header: "Amount", cell: (row) => money(row.cents), mono: true, align: "right" },
            ]}
          />
        </Panel>
      )}
      <div className="grid items-start gap-6 @[860px]/page:grid-cols-2">
        <Spending title="Spent by model" header="Model" lines={it.by_model} total={total} models />
        <Spending title="Spent by person or key" header="Person or key" lines={it.by_account} total={total} />
      </div>
      {notes.length > 0 ? <GapNote className="mb-0 mt-4">{notes.join(" ")}</GapNote> : null}
    </ConsolePage>
  );
}
