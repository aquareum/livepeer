"use client";

import { ranMs, wasCancelled, type DataSource, type EngineJob, type JobCancellation, type OperatorJobDetail, type UncertainJob } from "@livepeer/api-client";
import { Button, Chip, Sheet, cn } from "@livepeer/ui";
import { ChevronRight, RotateCw } from "lucide-react";
import { Fragment, useState, type ComponentType, type ReactNode } from "react";

import { host, label, span, usd } from "../components/format";
import { JobFacts, type DetailState } from "../components/job-detail";
import { ConsolePage, GapNote, JobStatus, wasPaid } from "../components/parts";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";

/** Cancelling a waiting job, or why it didn't go through. */
export type CancelJobResult = ({ ok: true } & JobCancellation) | { ok: false; error: string };

export interface JobsViewProps {
  jobs: EngineJob[];
  /** Jobs nobody can say the end of, from further back than the list, with what each took. Null when they couldn't be read. */
  uncertain: UncertainJob[] | null;
  /** Where each account is looked after in the console, by actor id. */
  accounts: Record<string, string>;
  readDetail: (id: string) => Promise<OperatorJobDetail>;
  cancel: (id: string) => Promise<CancelJobResult>;
  Link: ComponentType<{ href: string; className?: string; children: ReactNode }>;
  /** Display names by actor id. */
  names: Record<string, string>;
  retry: (id: string) => Promise<EngineJob | null>;
  /** The status to open on, when a link from another view asked for one. Anything that isn't a filter is ignored. */
  status?: string | undefined;
  /** "Mine / Everyone", beside the title. */
  filter?: ReactNode;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

const FILTERS = ["all", "queued", "running", "failed", "uncertain", "succeeded"] as const;
type JobsFilter = (typeof FILTERS)[number];
const FILTER_NAMES: Record<JobsFilter, string> = { all: "All", queued: "Waiting", running: "Running", failed: "Failed", uncertain: "Uncertain", succeeded: "Succeeded" };
const EMPTY: Record<JobsFilter, string> = {
  all: "No jobs yet. They appear here as they run.",
  queued: "Nothing is waiting.",
  running: "Nothing is running.",
  failed: "Nothing has failed.",
  uncertain: "Every job’s end is known.",
  succeeded: "Nothing has succeeded yet.",
};

function duration(job: EngineJob): string {
  const ran = ranMs(job);
  return ran === null ? "—" : span(ran);
}

/** What a job nobody can say the end of took. Its cost can be unknown, or not final. */
function fee(entry: UncertainJob): string {
  if (!entry.cost) return "unknown";
  if (entry.cost.status === "none") return "nothing";
  if (entry.cost.status === "pending") return "not final yet";
  return entry.cost.fees.fee_usd === null ? `${entry.cost.fees.fee_eth} ETH` : usd(entry.cost.fees.fee_usd, 4);
}

export function JobsView({ jobs: initial, uncertain, names, accounts, readDetail, cancel, retry, status, filter: whose, Link, sources }: JobsViewProps) {
  const can = useOperatorCan();
  const [jobs, setJobs] = useState(initial);
  const [filter, setFilter] = useState<JobsFilter>(FILTERS.find((value) => value === status) ?? "all");
  const [open, setOpen] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, DetailState>>({});
  const [asking, setAsking] = useState<EngineJob | null>(null);
  const [cancelling, setCancelling] = useState(false);
  /** What came of the last cancel. Said above the list, since the job may no longer be in the filter it was cancelled from. */
  const [said, setSaid] = useState<{ ok: boolean; message: string } | null>(null);
  const fees = new Map((uncertain ?? []).map((entry) => [entry.job.id, entry]));
  const shown =
    filter === "all" ? jobs
    : filter === "uncertain" ? (uncertain?.map((entry) => entry.job) ?? jobs.filter((job) => job.state === "uncertain"))
    : jobs.filter((job) => (filter === "failed" ? job.state === "failed" || job.state === "uncertain" : job.state === filter));
  const priced = filter === "uncertain";

  const read = (id: string) => {
    setDetails((current) => ({ ...current, [id]: { state: "loading" } }));
    readDetail(id)
      .then((detail): DetailState => ({ state: "read", detail }), (): DetailState => ({ state: "failed" }))
      .then((next) => setDetails((current) => ({ ...current, [id]: next })));
  };

  const toggle = (id: string) => {
    if (open === id) return setOpen(null);
    setOpen(id);
    // Asked for each time it opens: a cost becomes final, and a fee is given back, after a job has ended.
    read(id);
  };

  const onCancel = async () => {
    if (!asking) return;
    const { id, app } = asking;
    const whose = `${names[asking.actor_id] ?? asking.actor_id}’s ${label(app).toLowerCase()} job`;
    setSaid(null);
    setCancelling(true);
    const result = await cancel(id).catch((): CancelJobResult => ({ ok: false, error: "That didn’t reach the engine. Reload to see whether the job is still waiting." }));
    setCancelling(false);
    setAsking(null);
    if (!result.ok) return setSaid({ ok: false, message: `${whose} wasn’t cancelled. ${result.error}` });
    const next = result.job;
    if (next) setJobs((current) => current.map((job) => (job.id === id ? next : job)));
    setSaid(result.cancelled ? { ok: true, message: `${whose} was cancelled. It cost nothing.` } : { ok: false, message: `${whose} wasn’t cancelled. It had stopped waiting by then.` });
    if (result.cancelled) read(id);
  };

  const onRetry = async (id: string) => {
    setRetrying(id);
    const next = await retry(id).catch(() => null);
    if (next) setJobs((current) => current.map((job) => (job.id === id ? next : job)));
    setRetrying(null);
  };

  return (
    <ConsolePage title="Jobs" description="Every job, newest first, with the attempts the engine made and why a job failed." sources={sources} actions={whose} note="What was asked for and what was made are never shown here. Live sessions and retry are not served by the engine yet: sessions aren't listed, and Retry is simulated.">
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        {FILTERS.map((value) => (
          <Chip key={value} selected={filter === value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {FILTER_NAMES[value]}
            {value === "uncertain" && uncertain && uncertain.length > 0 ? <span className="ml-1.5 font-mono text-[11px] opacity-70">{uncertain.length}</span> : null}
          </Chip>
        ))}
      </div>
      <p role="status" className={cn("text-[13px]", said && "mb-3", said && !said.ok ? "text-destructive" : "text-muted-foreground")}>{said?.message}</p>
      {priced ? (
        <GapNote>
          {uncertain ? "The engine can’t say how these ended, so nothing is given back by itself. Each is yours to decide." : "What these cost couldn’t be read. Reload to try again."}
        </GapNote>
      ) : null}
      {shown.length === 0 ? (
        <div className="rounded-card border border-dashed border-input px-6 py-12 text-center text-[13px] text-muted-foreground">
          {EMPTY[jobs.length === 0 ? "all" : filter]}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-card border border-hairline bg-card">
          <table className="w-full border-collapse text-[13px] leading-[18px]">
            <caption className="sr-only">Jobs</caption>
            <thead>
              <tr className="border-b border-hairline text-left text-[11px] font-medium uppercase tracking-[0.04em] text-subtle-foreground">
                <th scope="col" className="h-9 w-8 pl-3" />
                <th scope="col" className="h-9 px-3 font-medium">Model or service</th>
                <th scope="col" className="hidden h-9 px-3 font-medium md:table-cell">Who</th>
                <th scope="col" className="h-9 px-3 font-medium max-md:text-right">Status</th>
                <th scope="col" className="hidden h-9 px-3 text-right font-medium md:table-cell">{priced ? "Fee" : "Ran"}</th>
                <th scope="col" className="hidden h-9 px-3 pr-4 text-right font-medium md:table-cell">Asked for</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {shown.map((job) => {
                const expanded = open === job.id;
                return (
                  <Fragment key={job.id}>
                    <tr className="transition-colors duration-150 hover:bg-hover">
                      <td className="pl-3">
                        <button type="button" aria-expanded={expanded} aria-label={`Details for job ${job.id}`} onClick={() => toggle(job.id)} className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-hover hover:text-foreground">
                          <ChevronRight className={`size-3.5 transition-transform duration-200 ${expanded ? "rotate-90" : ""}`} />
                        </button>
                      </td>
                      <td className="h-10 px-3 max-md:py-2">
                        {label(job.app)}
                        {/* On a phone's width the time sits under the name, so the table never scrolls sideways. */}
                        <span className="block whitespace-nowrap font-mono text-[11px] text-subtle-foreground md:hidden"><When at={job.created_at} /></span>
                      </td>
                      <td className="hidden h-10 px-3 md:table-cell">{(names[job.actor_id] ?? job.actor_id)}</td>
                      <td className="h-10 px-3 max-md:text-right"><JobStatus job={job} />{priced ? <span className="block whitespace-nowrap font-mono text-[11px] text-subtle-foreground md:hidden">{fee(fees.get(job.id) ?? { job, cost: null })}</span> : null}</td>
                      <td className="hidden h-10 whitespace-nowrap px-3 text-right font-mono text-[12px] text-muted-foreground md:table-cell">{priced ? fee(fees.get(job.id) ?? { job, cost: null }) : duration(job)}</td>
                      <td className="hidden h-10 whitespace-nowrap px-3 pr-4 text-right font-mono text-[12px] text-muted-foreground md:table-cell"><When at={job.created_at} /></td>
                    </tr>
                    {expanded ? (
                      <tr className="bg-muted">
                        <td colSpan={6} className="px-4 py-3">
                          <p className="break-all font-mono text-[11px] text-subtle-foreground">{job.id} · {job.app}</p>
                          <JobFacts job={job} detail={details[job.id] ?? { state: "loading" }} again={() => read(job.id)} />
                          {job.state === "uncertain" ? (
                            <p className="mt-2 max-w-[80ch] text-[13px] text-foreground">
                              {wasPaid(job) ? "A runner was paid, and no answer came back." : "A payment may have been sent, and no answer came back."} The work may have been done. The engine doesn’t run it again by itself, so it can’t pay twice.
                              {accounts[job.actor_id] ? <> To give the fee back, top up <Link href={accounts[job.actor_id] as string} className="underline underline-offset-2">{names[job.actor_id] ?? job.actor_id}</Link>.</> : null}
                            </p>
                          ) : null}
                          {wasCancelled(job) ? <p className="mt-2 text-[13px] text-muted-foreground">Cancelled while it waited. Nothing ran and nothing was paid.</p> : job.failure ? (
                            <p className="mt-2 text-[13px] text-destructive">
                              {job.failure.kind}: {job.failure.message}
                              {job.failure.payment_sent ? " Payment had already been sent." : ""}
                            </p>
                          ) : null}
                          <ol className="mt-2 flex flex-col gap-1">
                            {job.attempts.map((attempt) => (
                              <li key={attempt.number} className="flex flex-wrap items-center gap-x-3 font-mono text-[12px] text-muted-foreground">
                                <span>attempt {attempt.number}</span>
                                <span>{attempt.orchestrator_url ? host(attempt.orchestrator_url) : "no operator"}</span>
                                <span>{attempt.outcome}{attempt.status_code ? ` (${attempt.status_code})` : ""}</span>
                                {attempt.timings?.response_ms ? <span>{attempt.timings.response_ms} ms</span> : null}
                                <span>{attempt.payment_sent ? "paid" : "unpaid"}</span>
                              </li>
                            ))}
                          </ol>
                          {can("cancel_job") && job.state === "queued" ? (
                            <Button size="sm" variant="outline" className="mt-3" onClick={() => setAsking(job)}>Cancel</Button>
                          ) : null}
                          {can("retry_job") && !wasCancelled(job) && (job.state === "failed" || job.state === "uncertain") ? (
                            <Button size="sm" variant="outline" className="mt-3" disabled={retrying === job.id} onClick={() => onRetry(job.id)}>
                              <RotateCw />{retrying === job.id ? "Retrying…" : "Retry"}
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Sheet
        open={asking !== null}
        onOpenChange={(value) => !value && setAsking(null)}
        title="Cancel this job?"
        description={`It hasn’t started, so it costs nothing. ${asking ? (names[asking.actor_id] ?? "Whoever asked") : "Whoever asked"} sees that it was cancelled and can ask again.`}
      >
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setAsking(null)}>Let it wait</Button>
          <Button variant="destructive" className="flex-1" disabled={cancelling} onClick={() => void onCancel()}>{cancelling ? "Cancelling…" : "Cancel job"}</Button>
        </div>
      </Sheet>
    </ConsolePage>
  );
}
