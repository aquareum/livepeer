import { LONG_WAIT_S, type DataSource, type EngineHealth, type EngineJob, type MoneySeries, type OverviewStats, type OwnJob, type SpendStanding } from "@livepeer/api-client";
import { Badge, cn } from "@livepeer/ui";
import { ArrowRight, Check } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { count, usd } from "../components/format";
import { ConsolePage, GapNote, JobStatus, Meter, ModelName, Panel } from "../components/parts";
import { EnginePill } from "../components/engine-pill";
import { MarginChart } from "../components/margin-chart";
import { MoneyCardLoading } from "../components/money-card";
import { SpendChart } from "../components/spend-chart";
import { SpendBadge, spendNeeds } from "../components/spend-state";
import { Table } from "../components/table";
import { Lately } from "../components/when";
import { BalanceNow } from "../shell/balance";
import { OwnJobsTable } from "./own-jobs";

type LinkType = ComponentType<{ href: string; className?: string; children: ReactNode }>;

/** One thing a new instance needs before it is in use, worked out on each load from what is already there. */
export interface SetupStep {
  done: boolean;
  title: string;
  about: string;
  href: string;
  action: string;
}

export interface HomeProps {
  stats: OverviewStats;
  /** Null before the engine is first started, which setting up payments does. */
  health: EngineHealth | null;
  recent: EngineJob[];
  /** `HomeChart`, or `HomeChartLoading` while it is on its way. */
  chart: ReactNode;
  /** Display names by actor id. */
  names: Record<string, string>;
  /** What is left to pay the network with. Null when it couldn't be read. */
  standing: SpendStanding | null;
  /** Every customer there is, where jobs are sold. */
  customers: number | null;
  steps: ReadonlyArray<SetupStep>;
  /** Whether the instance sells what it runs, which is when revenue and margin mean something. */
  selling: boolean;
  /** Where each figure is acted on. */
  links: { funding: string; usage: string; failed: string; people: string; jobs: string; system: string };
  Link: LinkType;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

/** What is left to do before the instance is in use. Only the next thing is open, and the list goes once everything is done. */
function GettingStarted({ steps, Link }: { steps: ReadonlyArray<SetupStep>; Link: LinkType }) {
  const done = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done);
  return (
    <Panel title="Getting started" actions={<p className="font-mono text-[11px] text-muted-foreground">{done} of {steps.length} done</p>}>
      <ol className="divide-y divide-hairline rounded-card border border-hairline bg-card">
        {steps.map((step, index) => {
          const now = step === next;
          return (
            <li key={step.title} aria-current={now ? "step" : undefined} className={cn("flex flex-wrap items-center gap-x-3 gap-y-3 px-4", now ? "py-4" : "py-2.5")}>
              <span aria-hidden className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px]", now && "self-start", step.done ? "border-transparent bg-brand-fill text-background" : now ? "border-foreground" : "border-input text-muted-foreground")}>
                {step.done ? <Check className="size-3" strokeWidth={2.5} /> : index + 1}
              </span>
              <div className="min-w-0 flex-1 basis-[200px]">
                <p className={cn("text-[13px]", now ? "font-medium" : "text-muted-foreground")}>{step.title}<span className="sr-only">{step.done ? ", done" : now ? "" : ", not done"}</span></p>
                {now ? <p className="text-[13px] leading-5 text-muted-foreground">{step.about}</p> : null}
              </div>
              {now ? (
                <Link href={step.href} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-[13px] font-medium text-background transition-opacity hover:opacity-90 max-sm:ml-8">
                  {step.action}<ArrowRight aria-hidden className="size-3.5" />
                </Link>
              ) : null}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

/** Under the title on a phone, where the sidebar's figure is out of sight, once little is left. */
function RunningLow({ standing, href, Link }: { standing: SpendStanding; href: string; Link: LinkType }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 rounded-[4px] text-[13px] text-caution outline-none focus-visible:ring-1 focus-visible:ring-ring md:hidden">
      <span><span className="sr-only">Running low: </span>{usd(standing.left_usd)} left to pay the network</span>
      <ArrowRight aria-hidden className="size-3.5 shrink-0" />
    </Link>
  );
}

/** Where a seller is told that jobs have stopped for want of funding, or that nobody can say whether they will. */
function NoFunding({ standing, href, Link }: { standing: SpendStanding | null; href: string; Link: LinkType }) {
  if (!standing) return <GapNote>What is left to pay the network with couldn&rsquo;t be read. <Link href={href} className="underline underline-offset-2">Open Funding</Link> to see why.</GapNote>;
  if (standing.state !== "blocked" || standing.funded_usd === 0) return null;
  return (
    <div role="status" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-hairline bg-card px-4 py-3 text-[13px]">
      <SpendBadge state="blocked" />
      <p className="min-w-0 flex-1 basis-[240px]">{spendNeeds(standing)}</p>
      <Link href={href} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-3 font-medium text-background transition-opacity hover:opacity-90">Open Funding<ArrowRight aria-hidden className="size-3.5" /></Link>
    </div>
  );
}

/** A figure that opens the page where it is acted on. `wide` fills a row of two that would be left with a gap. */
function Figure({ label: name, value, hint, meter, href, Link, wide = false }: { label: string; value: string; hint?: ReactNode; meter?: ReactNode; href: string; Link: LinkType; wide?: boolean }) {
  return (
    <Link href={href} className={cn("group relative flex flex-col rounded-card border border-hairline bg-card p-4 outline-none lg:px-5 transition-colors hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring", wide && "max-lg:col-span-2")}>
      <span className="text-[13px] leading-5 text-muted-foreground">
        {name}
        <ArrowRight aria-hidden className="absolute right-4 top-4 size-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      </span>
      <span className="mt-0.5 text-[26px] font-semibold leading-8 tabular-nums tracking-[-0.02em]">{value}</span>
      {hint ? <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-subtle-foreground">{hint}</span> : null}
      {meter ? <span className="mt-auto block pt-2">{meter}</span> : null}
    </Link>
  );
}

const NoChart = ({ children }: { children: ReactNode }) => <div className="flex min-h-[240px] items-center justify-center rounded-card border border-dashed border-input px-6 text-center text-[13px] text-muted-foreground">{children}</div>;

/** What came in and went out over a range, or only what was spent where nothing is sold. Null when it couldn't be read. */
export function HomeChart({ money, selling, ranges }: { money: MoneySeries | null; selling: boolean; ranges: ReactNode }) {
  if (!money) return <NoChart><span className="flex flex-col items-center gap-3">These figures couldn’t be read from the engine. Try again in a moment.{ranges}</span></NoChart>;
  return selling ? <MarginChart series={money} ranges={ranges} /> : <SpendChart series={money} ranges={ranges} />;
}

/** The chart's card while its figures are read, at the height it will have. */
export function HomeChartLoading({ selling, ranges }: { selling: boolean; ranges: ReactNode }) {
  return (
    <MoneyCardLoading name={selling ? "Margin, revenue and network cost" : "Spent"} figures={selling ? 3 : 1} ranges={ranges} />
  );
}

/** Home for the people who run the instance: whether it works, whether there is money left, and what ran lately. */
export function HomeView({ stats, chart, health, recent, names, customers, standing, steps, selling, links, Link, sources }: HomeProps) {
  const started = steps.every((step) => step.done);
  // One quiet for a fortnight can still have a year to look at.
  const used = recent.length > 0 || stats.series.some((day) => day.wholesale_usd > 0);
  const jobs = [
    { name: "running", many: health?.running_jobs ?? 0, bad: false },
    { name: "waiting", many: health?.queued_jobs ?? 0, bad: (health?.oldest_queued_s ?? 0) >= LONG_WAIT_S },
    { name: "failed", many: stats.jobs_failed_today, bad: true },
  ].filter(({ many }) => many > 0);
  // Beside the chart where there is room, and under it on a phone, where the last two share a row.
  const figures = (
    <div className="grid grid-cols-2 gap-3 lg:auto-rows-fr lg:grid-cols-1">
      <Figure wide label="Left to pay the network" value={standing ? usd(standing.left_usd) : "—"} hint={!standing ? "couldn’t be read" : standing.funded_usd === 0 ? "nothing funded yet" : <>{standing.state === "active" ? null : <SpendBadge state={standing.state} />}{usd(stats.wholesale_usd)} spent today</>} href={links.funding} Link={Link} />
      <Figure label="Jobs today" value={count(stats.jobs_today)} hint={jobs.length > 0 ? jobs.map(({ name, many, bad }) => <span key={name} className={cn(bad && "text-destructive")}>{count(many)} {name}</span>) : undefined} href={links.jobs} Link={Link} />
      <Figure label={selling ? "Customers this week" : "People this week"} value={count(stats.active_users)} hint={customers !== null && customers >= stats.active_users && customers > 0 ? `of ${count(customers)} in all` : undefined} href={links.people} Link={Link} />
    </div>
  );
  return (
    <ConsolePage title="Home" sources={sources} actions={<>{selling && standing?.state === "at_risk" ? <RunningLow standing={standing} href={links.funding} Link={Link} /> : null}{health ? <EnginePill health={health} system={links.system} Link={Link} /> : null}</>}>
      <BalanceNow standing={standing} />
      {started ? null : <GettingStarted steps={steps} Link={Link} />}
      {selling ? <NoFunding standing={standing} href={links.funding} Link={Link} /> : null}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
        {used ? chart : <NoChart>{selling ? "Nothing has been sold yet. What you keep each day appears here." : "Nothing has been spent yet. Each day’s spend appears here."}</NoChart>}
        {figures}
      </div>

      <Panel title="Latest jobs" className="mt-6" actions={<Link href={links.jobs} className="text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">All jobs</Link>}>
        <Table
          caption="Latest jobs"
          rows={recent}
          rowKey={(job) => job.id}
          empty="No jobs yet. They appear here as they run."
          columns={[
            { key: "app", header: "Model", cell: (job) => <ModelName app={job.app} /> },
            { key: "user", header: "Who", cell: (job) => (names[job.actor_id] ?? job.actor_id), wide: true },
            { key: "state", header: "Status", cell: (job) => <JobStatus job={job} /> },
            { key: "when", header: "Asked for", cell: (job) => <Lately at={job.created_at} />, mono: true, align: "right" },
          ]}
        />
      </Panel>
    </ConsolePage>
  );
}

export interface TeammateHomeProps {
  /** Their own budget, in dollars. */
  left: string;
  granted: string;
  spentToday: number;
  jobsToday: number;
  failedToday: number;
  recent: OwnJob[];
  /** Whether the service is working. Nothing else about the engine, or the instance's money, is theirs to see. */
  working: boolean;
  links: { budget: string; usage: string; jobs: string; start: string };
  Link: LinkType;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

/** Home for someone who uses the instance and doesn't run it: the same page, about themselves. */
export function TeammateHomeView({ left, granted, spentToday, jobsToday, failedToday, recent, working, links, Link, sources }: TeammateHomeProps) {
  return (
    <ConsolePage title="Home" sources={sources} actions={<Badge tone={working ? "live" : "warn"}>{working ? "Working" : "Not working"}</Badge>}>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Figure wide label="Left of your budget" href={links.budget} Link={Link} value={usd(left)} hint={`of ${usd(granted)}`} meter={Number(granted) > 0 ? <Meter left={Number(left)} of={Number(granted)} tone={Number(left) <= 0 ? "bad" : "good"} /> : null} />
        <Figure label="Your spend today" href={links.usage} Link={Link} value={usd(spentToday)} />
        <Figure label="Your jobs today" href={links.jobs} Link={Link} value={count(jobsToday)} hint={<span className={cn(failedToday > 0 && "text-destructive")}>{count(failedToday)} failed</span>} />
      </div>
      <Panel title="Your latest jobs" actions={recent.length > 0 ? <Link href={links.jobs} className="text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">All your jobs</Link> : <Link href={links.start} className="text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">How to run one</Link>}>
        <OwnJobsTable jobs={recent} />
      </Panel>
    </ConsolePage>
  );
}
