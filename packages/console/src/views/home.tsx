import type { DataSource, EngineHealth, EngineJob, OverviewStats, OwnJob, SpendStanding } from "@livepeer/api-client";
import { Badge, cn, Tooltip } from "@livepeer/ui";
import { ArrowRight, Check } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { ago, count, usd } from "../components/format";
import { ConsolePage, GapNote, JobStatus, Meter, ModelName, Panel, Queue, Stat, Status } from "../components/parts";
import { SpendBadge, SpendHint, SpendMeter, spendNeeds } from "../components/spend-state";
import { Table } from "../components/table";
import { When } from "../components/when";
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
  /** Display names by actor id. */
  names: Record<string, string>;
  /** What is left to pay the network with. Null when it couldn't be read. */
  standing: SpendStanding | null;
  steps: ReadonlyArray<SetupStep>;
  /** Whether the instance sells what it runs, which is when revenue and margin mean something. */
  selling: boolean;
  /** Where each figure is acted on. */
  links: { funding: string; usage: string; failed: string; people: string; jobs: string };
  Link: LinkType;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

const shortDate = (day: string): string => new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(`${day}T00:00`));

/** What a day earned, split at zero: network cost and margin above the line, any loss below it. */
function split({ revenue_usd: revenue, wholesale_usd: cost }: OverviewStats["series"][number]) {
  return { covered: Math.min(revenue, cost), margin: Math.max(0, revenue - cost), loss: Math.max(0, cost - revenue) };
}

function Swatch({ className, children }: { className: string; children: ReactNode }) {
  return <span className="flex items-center gap-1.5"><span className={cn("size-2 rounded-[2px]", className)} />{children}</span>;
}

/** The fortnight in one line, so the chart has numbers without hovering. */
function Totals({ series }: { series: OverviewStats["series"] }) {
  const revenue = series.reduce((total, day) => total + day.revenue_usd, 0);
  const cost = series.reduce((total, day) => total + day.wholesale_usd, 0);
  return (
    <p className="font-mono text-[11px] text-muted-foreground">
      {usd(revenue)} revenue · {usd(cost)} network cost · {usd(revenue - cost)} margin
    </p>
  );
}

/**
 * Fourteen days of revenue, network cost and margin. Each day is a button with its figures in a
 * tooltip and its label, so the numbers are there for keyboard and screen readers too.
 */
function Bars({ series, estimated }: { series: OverviewStats["series"]; estimated: boolean }) {
  const days = series.map((day) => ({ ...day, ...split(day) }));
  const up = Math.max(0, ...days.map((day) => day.revenue_usd));
  const down = Math.max(0, ...days.map((day) => day.loss));
  const above = up + down > 0 ? (up / (up + down)) * 100 : 100;
  // A loss is only red once revenue is real; an estimate doesn't get to claim one.
  const lossTone = estimated ? "hatch bg-foreground/[0.04] text-foreground/30" : "bg-destructive/70";
  // Too thin to show stripes, which would come out as crumbs: a plain line in their tone.
  const thin = (loss: number) => estimated && loss < (up + down) * 0.05;
  const pct = (value: number, of: number) => (of > 0 ? `${(value / of) * 100}%` : "0%");

  return (
    <div className="flex flex-1 flex-col rounded-card border border-hairline bg-card p-4">
      <div className="relative flex min-h-[132px] flex-1 gap-1.5" role="group" aria-label="Revenue, network cost and margin per day">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-hairline" style={{ top: `${above}%` }} />
        {days.map((day, index) => {
          const today = index === days.length - 1;
          const name = today ? "Today" : shortDate(day.day);
          const margin = day.revenue_usd - day.wholesale_usd;
          return (
            <Tooltip
              key={day.day}
              content={
                <div className="flex min-w-[148px] flex-col gap-1">
                  <p className="font-medium">{name}</p>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 font-mono text-[11px]">
                    <dt className="text-muted-foreground">Revenue</dt><dd className="text-right">{usd(day.revenue_usd)}</dd>
                    <dt className="text-muted-foreground">Network cost</dt><dd className="text-right">{usd(day.wholesale_usd)}</dd>
                    <dt className="text-muted-foreground">Margin</dt><dd className="text-right">{usd(margin)}</dd>
                  </dl>
                  {estimated ? <p className="text-[11px] text-subtle-foreground">Revenue estimated</p> : null}
                </div>
              }
            >
              <button
                type="button"
                aria-label={`${name}: revenue ${usd(day.revenue_usd)}, network cost ${usd(day.wholesale_usd)}, margin ${usd(margin)}`}
                className="group flex h-full flex-1 flex-col items-center rounded-[4px] outline-none transition-colors hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.06] focus-visible:ring-1 focus-visible:ring-ring"
              >
                <span className="flex w-full max-w-[28px] flex-col justify-end" style={{ height: `${above}%` }}>
                  {day.margin > 0 ? <span className="w-full rounded-t-[4px] bg-margin" style={{ height: pct(day.margin, up) }} /> : null}
                  {day.covered > 0 ? <span className={cn("w-full bg-cost", day.margin > 0 ? "mt-px" : "rounded-t-[4px]")} style={{ height: pct(day.covered, up) }} /> : null}
                </span>
                <span className="flex w-full max-w-[28px] flex-col" style={{ height: `${100 - above}%` }}>
                  {day.loss > 0 ? <span className={cn("mt-px min-h-[3px] w-full rounded-b-[4px]", thin(day.loss) ? "bg-foreground/15" : lossTone)} style={{ height: pct(day.loss, down) }} /> : null}
                </span>
              </button>
            </Tooltip>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-subtle-foreground">
        <span>{series[0] ? shortDate(series[0].day) : null}</span>
        <span className="flex items-center gap-3">
          <Swatch className="bg-cost">Network cost</Swatch>
          <Swatch className="bg-margin">Margin</Swatch>
          {down > 0 ? <Swatch className={lossTone}>Loss</Swatch> : null}
        </span>
        <span>Today</span>
      </div>
    </div>
  );
}

/** Fourteen days of what the network was paid: one series, so a bar is the day and its figure is in the tooltip. */
function SpendBars({ series }: { series: OverviewStats["series"] }) {
  const most = Math.max(0, ...series.map((day) => day.wholesale_usd));
  return (
    <div className="flex flex-1 flex-col rounded-card border border-hairline bg-card p-4">
      <div className="flex min-h-[132px] flex-1 items-stretch gap-1.5" role="group" aria-label="Spend per day">
        {series.map((day, index) => {
          const name = index === series.length - 1 ? "Today" : shortDate(day.day);
          return (
            <Tooltip key={day.day} content={<span className="font-mono text-[11px]">{name} · {usd(day.wholesale_usd)}</span>}>
              <button type="button" aria-label={`${name}: ${usd(day.wholesale_usd)}`} className="flex h-full flex-1 flex-col items-center justify-end rounded-[4px] outline-none transition-colors hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.06] focus-visible:ring-1 focus-visible:ring-ring">
                <span className="w-full max-w-[28px] rounded-t-[4px] bg-cost" style={{ height: most > 0 ? `${(day.wholesale_usd / most) * 100}%` : "0%" }} />
              </button>
            </Tooltip>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-subtle-foreground">
        <span>{series[0] ? shortDate(series[0].day) : null}</span>
        <span>Today</span>
      </div>
    </div>
  );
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
    <Link href={href} className={cn("group flex flex-col rounded-card border border-hairline bg-card px-4 py-3 outline-none transition-colors hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring", wide && "max-lg:col-span-2")}>
      <span className="flex items-center justify-between gap-2 text-[12px] text-subtle-foreground">
        {name}
        <ArrowRight aria-hidden className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      </span>
      <span className="mt-1 text-[22px] font-semibold leading-7 tabular-nums tracking-[-0.01em]">{value}</span>
      {hint ? <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-subtle-foreground">{hint}</span> : null}
      {meter ? <span className="mt-auto block pt-2">{meter}</span> : null}
    </Link>
  );
}

/** Home for the people who run the instance: whether it works, whether there is money left, and what ran lately. */
export function HomeView({ stats, health, recent, names, standing, steps, selling, links, Link, sources }: HomeProps) {
  const started = steps.every((step) => step.done);
  const spent = stats.series.reduce((total, day) => total + day.wholesale_usd, 0);
  const estimate = stats.revenue_estimated ? "estimated" : undefined;
  const progress = stats.pending_usd > 0 ? `${usd(stats.pending_usd)} in progress` : undefined;
  const jobsToday = <Figure label="Jobs today" href={stats.jobs_failed_today > 0 ? links.failed : links.jobs} Link={Link} value={count(stats.jobs_today)} hint={<span className={cn(stats.jobs_failed_today > 0 && "text-destructive")}>{count(stats.jobs_failed_today)} failed</span>} />;
  return (
    <ConsolePage title="Home" sources={sources} actions={selling && standing?.state === "at_risk" ? <RunningLow standing={standing} href={links.funding} Link={Link} /> : null}>
      <BalanceNow standing={standing} />
      {started ? null : <GettingStarted steps={steps} Link={Link} />}
      {selling ? (
        <>
          <NoFunding standing={standing} href={links.funding} Link={Link} />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Figure label="Customers active" href={links.people} Link={Link} value={count(stats.active_users)} hint="in the last 7 days" />
            {jobsToday}
            <Stat label="Revenue today" value={usd(stats.revenue_usd)} hint={estimate} about={stats.revenue_estimated ? "Network cost at your default markup, until the payment provider reports what customers were charged." : undefined} />
            <Figure label="Network cost today" href={links.usage} Link={Link} value={usd(stats.wholesale_usd)} hint={progress} />
            {/* An estimated margin stays neutral: colour would claim a profit or loss the provider hasn’t confirmed. */}
            <div className="max-lg:col-span-2 [&>*]:h-full">
              <Stat label="Margin today" value={usd(stats.margin_usd)} hint={estimate} tone={stats.revenue_estimated ? undefined : stats.margin_usd >= 0 ? "positive" : "negative"} about="Revenue less what the network was paid, your team's jobs included." />
            </div>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Figure
            label="Left to spend" href={links.funding} Link={Link}
            value={standing ? usd(standing.left_usd) : "—"}
            meter={standing ? <SpendMeter standing={standing} /> : null}
            hint={standing ? <><SpendHint standing={standing} />{spendNeeds(standing) ? <span className="whitespace-normal font-sans">{spendNeeds(standing)}</span> : null}</> : "couldn't be read"}
          />
          <Figure label="Spend today" href={links.usage} Link={Link} value={usd(stats.wholesale_usd)} hint={progress ?? "paid to the network"} />
          {jobsToday}
          <Figure label="People active" href={links.people} Link={Link} value={count(stats.active_users)} hint="in the last 7 days" />
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
        <Panel title="Last 14 days" className="mb-0 flex flex-col" actions={selling ? <Totals series={stats.series} /> : <p className="font-mono text-[11px] text-muted-foreground">{usd(spent)} spent</p>}>
          {spent === 0 ? <div className="flex min-h-[132px] flex-1 items-center justify-center rounded-card border border-dashed border-input px-6 text-center text-[13px] text-muted-foreground">Nothing has been spent yet. Each day&rsquo;s spend appears here.</div>
            : selling ? <Bars series={stats.series} estimated={stats.revenue_estimated} /> : <SpendBars series={stats.series} />}
        </Panel>
        <Panel title="Engine" className="mb-0 flex flex-col">
          {health ? (
            <dl className="flex flex-1 flex-col divide-y divide-hairline rounded-card border border-hairline bg-card text-[13px]">
              {[
                ["Status", <Status key="s" value={health.ready ? "ready" : "failed"} />],
                ["Jobs running", count(health.running_jobs)],
                ["Jobs waiting", <Queue key="q" health={health} />],
                ["Last cost sync", health.cost_sync_error ?? ago(health.cost_sync_at)],
                ["Version", health.version],
              ].map(([term, value]) => (
                <div key={String(term)} className="flex min-h-9 flex-1 items-center justify-between gap-4 px-4">
                  <dt className="text-muted-foreground">{term}</dt>
                  <dd className="font-mono text-[12px]">{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <div className="flex min-h-[132px] flex-1 items-center justify-center rounded-card border border-dashed border-input px-6 text-center text-[13px] text-muted-foreground">It starts once payments are set up.</div>
          )}
        </Panel>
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
            { key: "when", header: "Started", cell: (job) => <When at={job.created_at} />, mono: true, align: "right" },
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
