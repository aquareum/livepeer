"use client";

import { ranMs, type DataSource, type EngineJob, type EngineJobCost, type JobCancellation, type OperatorJobDetail, type UncertainJob } from "@livepeer/api-client";
import { answered, Button, MultiSelect, Sheet, cn } from "@livepeer/ui";
import { Bot, ChevronRight } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";

import { usePointedAt } from "../chat/chat-state";
import { DayHeading, byDay } from "../components/days";
import { DownloadButton } from "../components/download-button";
import { label, span, usd } from "../components/format";
import { JobOpened, ON_OPEN_ROW, type DetailState } from "../components/job-detail";
import { ALL_JOBS, JOB_STATUSES, jobsNarrowed, type JobStatusChosen, type JobsFilter } from "../components/jobs";
import { Filters, ShowMore } from "../components/list-parts";
import { Amount, ConsolePage, GapNote, JobStatus, ModelName } from "../components/parts";
import { SearchField } from "../components/search-field";
import { TimeMenu } from "../components/time-menu";
import { Unfold } from "../components/unfold";
import { Clock, useDays } from "../components/when";
import { useOperatorCan } from "../shell/role";

/** Cancelling a waiting job, or why it didn't go through. */
export type CancelJobResult = ({ ok: true } & JobCancellation) | { ok: false; error: string };

export interface JobsViewProps {
  jobs: EngineJob[];
  filter: JobsFilter;
  onFilter: (filter: JobsFilter) => void;
  /** Whether what was just chosen is on its way. */
  waiting: boolean;
  /** Who asked for the jobs there are, and which models ran them, to choose from. */
  people: ReadonlyArray<string>;
  models: ReadonlyArray<string>;
  /** Where the same jobs are as a spreadsheet, however far back they go. */
  download: string;
  /** Adds the ones before these to the list. Null when there are none. */
  onMore: (() => void) | null;
  /** Whether those are on their way. */
  adding: boolean;
  /** When the oldest job that can be looked through was asked for. Null when all of them can be. */
  reaches: string | null;
  /** What each job that has ended cost, by id, some of them at a time. Still being read when the page is first shown, so the list doesn't wait for it. */
  costs: ReadonlyArray<Promise<Record<string, EngineJobCost | null>>>;
  /** Whether the instance charges for what it runs, so that a job's cost is said to be the network's. */
  selling: boolean;
  /** Jobs nobody can say the end of, with what each took. Null when they couldn't be read. */
  uncertain: UncertainJob[] | null;
  /** Where each account is looked after in the console, by actor id. */
  accounts: Record<string, string>;
  readDetail: (id: string) => Promise<OperatorJobDetail>;
  cancel: (id: string) => Promise<CancelJobResult>;
  Link: ComponentType<{ href: string; className?: string; children: ReactNode }>;
  /** Display names by actor id. */
  names: Record<string, string>;
  /** The team's agent looking into a job now, by the job's id. */
  agents: Record<string, string>;
  /** The id a shared key's app gave for whoever each job was for, by the job's id. */
  customers: Record<string, string>;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
}

const STATUS_NAMES: Readonly<Record<JobStatusChosen, string>> = { queued: "Waiting", running: "Running", failed: "Failed", uncertain: "Uncertain", succeeded: "Succeeded" };


/** How wide each column is, the same in every day's table and in the names above the first. The model's takes what is left. */
const COLUMN = { who: "w-[150px] @min-[1024px]/page:w-[230px]", status: "w-[124px] @min-[776px]/page:w-[150px]", ran: "w-[80px]", cost: "w-[110px]", asked: "w-[92px]", arrow: "w-[42px]" } as const;
/**
 * Below where there is room for a column of its own, it is there with no width: an opened row spans every column, and would
 * bring one that was taken away back as an empty one. Who asked, when and the cost are then under the model and the status.
 */
const ROOM = {
  cell: "@max-[776px]/page:invisible @max-[776px]/page:w-0! @max-[776px]/page:overflow-hidden @max-[776px]/page:p-0!",
  ran: "@max-[1024px]/page:invisible @max-[1024px]/page:w-0! @max-[1024px]/page:overflow-hidden @max-[1024px]/page:p-0!",
} as const;

function duration(job: EngineJob): string {
  const ran = ranMs(job);
  return ran === null ? "—" : span(ran);
}

/** What the network was paid for a job. It can be unknown, or not final. */
function fee(cost: EngineJobCost | null | undefined): ReactNode {
  if (!cost) return "unknown";
  if (cost.status === "none") return usd(0);
  if (cost.status === "pending") return "not final yet";
  return cost.fees.fee_usd === null ? `${cost.fees.fee_eth} ETH` : <Amount value={cost.fees.fee_usd} />;
}

/** The costs read so far. One that is known stays while the list is read again, so adding to the list doesn't blank what is in it. */
function useCosts(costs: JobsViewProps["costs"]): Record<string, EngineJobCost | null> {
  const [known, setKnown] = useState<Record<string, EngineJobCost | null>>({});
  useEffect(() => {
    for (const some of costs)
      some.then((read) => setKnown((current) => ({ ...current, ...Object.fromEntries(Object.entries(read).map(([id, cost]) => [id, cost ?? current[id] ?? null])) })), () => {});
  }, [costs]);
  return known;
}

export function JobsView({ jobs: listed, filter, onFilter, waiting, people, models, download, onMore, adding, reaches, costs, selling, uncertain, names, agents, customers, accounts, readDetail, cancel, Link, sources }: JobsViewProps) {
  const can = useOperatorCan();
  const dayOf = useDays();
  /** Jobs changed from here since the list was read, by id. */
  const [changed, setChanged] = useState<Record<string, EngineJob>>({});
  const jobs = listed.map((job) => changed[job.id] ?? job);
  const [open, setOpen] = useState<string | null>(null);
  /** The row on its way shut, which is still there until it is. */
  const [closing, setClosing] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, DetailState>>({});
  const [asking, setAsking] = useState<EngineJob | null>(null);
  const [cancelling, setCancelling] = useState(false);
  /** What came of the last cancel. Said above the list, since the job can be anywhere in it. */
  const [said, setSaid] = useState<{ ok: boolean; message: string } | null>(null);
  const uncertainCosts = new Map((uncertain ?? []).map((entry) => [entry.job.id, entry.cost]));
  const known = useCosts(costs);
  // The chat beside the list points at the jobs its answer is about, when any of them is here.
  const pointed = usePointedAt();
  const firstPointed = pointed ? jobs.find((job) => pointed.has(job.id))?.id : undefined;
  const pointing = pointed !== null && firstPointed !== undefined;
  const pointedRow = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (firstPointed) pointedRow.current?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [pointed, firstPointed]);
  const ended = (job: EngineJob) => job.state !== "queued" && job.state !== "running";
  /** A job's cost, once it has ended. */
  const costOf = (job: EngineJob): ReactNode => {
    if (!ended(job)) return "—";
    if (job.attempts.length === 0) return usd(0);
    if (uncertainCosts.has(job.id)) return fee(uncertainCosts.get(job.id));
    return job.id in known ? fee(known[job.id]) : "…";
  };

  const read = (id: string) => {
    setDetails((current) => ({ ...current, [id]: { state: "loading" } }));
    readDetail(id)
      .then((detail): DetailState => ({ state: "read", detail }), (): DetailState => ({ state: "failed" }))
      .then((next) => setDetails((current) => ({ ...current, [id]: next })));
  };

  const toggle = (id: string) => {
    setClosing(open);
    if (open === id) return setOpen(null);
    setOpen(id);
    // Asked for each time it opens: a cost becomes final, and a fee is given back, after a job has ended.
    read(id);
  };

  // An address that names one job, as a square in the chat does, opens it.
  const sought = jobs.length === 1 && jobs[0]?.id === filter.search ? filter.search : null;
  useEffect(() => {
    if (sought) toggle(sought);
    // Once for each job named. After that the row is theirs to close.
  }, [sought]);

  const onCancel = async () => {
    if (!asking) return;
    const { id, app } = asking;
    const whose = `${names[asking.actor_id] ?? asking.actor_id}’s ${label(app).toLowerCase()} job`;
    setSaid(null);
    setCancelling(true);
    const result = await answered(cancel(id)).catch((): CancelJobResult => ({ ok: false, error: "That didn’t reach the engine. Reload to see whether the job is still waiting." }));
    setCancelling(false);
    setAsking(null);
    if (!result.ok) return setSaid({ ok: false, message: `${whose} wasn’t cancelled. ${result.error}` });
    const next = result.job;
    if (next) setChanged((current) => ({ ...current, [id]: next }));
    setSaid(result.cancelled ? { ok: true, message: `${whose} was cancelled. It cost nothing.` } : { ok: false, message: `${whose} wasn’t cancelled. It had stopped waiting by then.` });
    if (result.cancelled) read(id);
  };

  const narrowed = jobsNarrowed(filter);
  const costName = selling ? "Network cost" : "Cost";
  const nameOf = (id: string) => names[id] ?? id;
  const personOf = (id: string) => (accounts[id] ? <Link href={accounts[id]} className="underline-offset-2 hover:underline">{nameOf(id)}</Link> : nameOf(id));
  // An address can name someone or a model with no job in the list. The menu still says that the list is narrowed.
  const optionsOf = (there: ReadonlyArray<string>, chosen: ReadonlyArray<string>, name: (id: string) => string) =>
    [...new Set([...there, ...chosen])].map((id) => ({ value: id, label: name(id) })).sort((a, b) => a.label.localeCompare(b.label));

  return (
    <ConsolePage title="Jobs" ask={["Why did jobs fail this week?", "What is waiting right now?"]} sources={sources} actions={jobs.length > 0 ? <DownloadButton href={download} what="these jobs" /> : null} note="What was asked for and what was made are never shown here. Live sessions are not served by the engine yet, so they aren't listed.">
      <div className="mb-3 flex flex-col gap-3 @min-[776px]/page:flex-row-reverse @min-[776px]/page:items-center @min-[776px]/page:justify-between">
        <SearchField label="Search jobs" search={filter.search} placeholder="Search by person, model or job id" searching={waiting} onSearch={(search) => onFilter({ ...filter, search })} />
        <Filters>
          <MultiSelect id="jobs-statuses" name="Status" many="statuses" searchLabel="Status" all="Any status" values={filter.statuses} onValuesChange={(statuses) => onFilter({ ...filter, statuses })} groups={[{ options: JOB_STATUSES.map((status) => ({ value: status, label: status === "uncertain" && uncertain?.length ? `${STATUS_NAMES[status]} (${uncertain.length})` : STATUS_NAMES[status] })) }]} />
          <MultiSelect id="jobs-people" name="Person" many="people" searchLabel="Find someone" all="Everyone" values={filter.people} onValuesChange={(chosen) => onFilter({ ...filter, people: chosen })} groups={[{ options: optionsOf(people, filter.people, nameOf) }]} />
          <MultiSelect id="jobs-models" name="Model" many="models" searchLabel="Find a model" all="All models" values={filter.models} onValuesChange={(chosen) => onFilter({ ...filter, models: chosen })} groups={[{ options: optionsOf(models, filter.models, label) }]} />
          <TimeMenu label="Asked for" value={filter.when} onChange={(when) => onFilter({ ...filter, when })} />
        </Filters>
      </div>
      <p role="status" className={cn("text-[13px]", said && "mb-3", said && !said.ok ? "text-destructive" : "text-muted-foreground")}>{said?.message}</p>
      {filter.statuses.length === 1 && filter.statuses[0] === "uncertain" ? (
        <GapNote>
          {uncertain ? "The engine can’t say how these ended, so nothing is given back by itself. Each is yours to decide." : "What these cost couldn’t be read. Reload to try again."}
        </GapNote>
      ) : null}
      {jobs.length === 0 ? (
        <div className="rounded-card border border-dashed border-input px-6 py-12 text-center text-[13px] text-muted-foreground">
          {narrowed ? (
            <>
              <p>No jobs match.</p>
              <button type="button" onClick={() => onFilter(ALL_JOBS)} className="mt-2 text-[13px] font-medium text-foreground underline underline-offset-4">Show all jobs</button>
            </>
          ) : "No jobs yet. They appear here as they run."}
        </div>
      ) : (
        <div aria-busy={waiting} className={cn("space-y-4 text-[13px] leading-[18px] transition-opacity duration-200", waiting && "opacity-60")}>
          {byDay(jobs, (job) => dayOf(job.created_at)).map(([day, those], index) => (
            <section key={day} aria-label={day}>
              <DayHeading day={day}>
                {/* Each table says its own to a screen reader. */}
                {index === 0 ? (
                  <div aria-hidden className="hidden text-[12px] text-subtle-foreground @min-[776px]/page:flex">
                    <span className={cn("px-3", COLUMN.who)}>Who</span>
                    <span className={cn("px-3", COLUMN.status)}>Status</span>
                    <span className={cn("hidden px-3 text-right @min-[1024px]/page:block", COLUMN.ran)}>Ran</span>
                    <span className={cn("px-3 text-right", COLUMN.cost)}>{costName}</span>
                    <span className={cn("px-3 text-right", COLUMN.asked)}>Asked for</span>
                    <span className={COLUMN.arrow} />
                  </div>
                ) : null}
              </DayHeading>
              <div className="overflow-hidden rounded-card border border-hairline bg-card">
                <table className="w-full table-fixed border-collapse">
                  <caption className="sr-only">Jobs, {day}</caption>
                  {/* No height of its own: it gives the columns their widths, and their names to a screen reader. */}
                  <thead>
                    <tr>
                      <th scope="col" className="p-0"><span className="sr-only">Model</span></th>
                      <th scope="col" className={cn("p-0", ROOM.cell, COLUMN.who)}><span className="sr-only">Who</span></th>
                      <th scope="col" className={cn("p-0", COLUMN.status)}><span className="sr-only">Status</span></th>
                      <th scope="col" className={cn("p-0", ROOM.ran, COLUMN.ran)}><span className="sr-only">Ran</span></th>
                      <th scope="col" className={cn("p-0", ROOM.cell, COLUMN.cost)}><span className="sr-only">{costName}</span></th>
                      <th scope="col" className={cn("p-0", ROOM.cell, COLUMN.asked)}><span className="sr-only">Asked for</span></th>
                      <th scope="col" className={cn("p-0", COLUMN.arrow)}><span className="sr-only">Details</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {those.map((job) => {
                      const expanded = open === job.id;
                      return (
                        <Fragment key={job.id}>
                          {/* The arrow is what opens it for a keyboard. For a pointer the whole row does. */}
                          <tr
                            ref={job.id === firstPointed ? pointedRow : undefined}
                            onClick={(event) => !(event.target as Element).closest("a, button") && toggle(job.id)}
                            className={cn("cursor-pointer transition-[background-color,opacity] duration-200 hover:bg-hover", expanded && "bg-hover", pointing && (pointed.has(job.id) ? "bg-hover" : !expanded && "opacity-35 hover:opacity-100"), (expanded || closing === job.id) && "border-b-0")}
                          >
                            <td className="h-10 pl-4 pr-3 @max-[776px]/page:py-2.5">
                              <ModelName app={job.app}>
                                {label(job.app)}
                                {agents[job.id] ? <span role="img" aria-label={`${agents[job.id]} is looking into this`} title={`${agents[job.id]} is looking into this`} className="ml-1.5 inline-flex align-[-2px] text-muted-foreground"><Bot aria-hidden className="size-3.5" strokeWidth={1.75} /></span> : null}
                                <span className="block truncate text-[12px] text-muted-foreground @min-[776px]/page:hidden">{personOf(job.actor_id)}</span>
                                <span className="block whitespace-nowrap text-[12px] tabular-nums text-subtle-foreground @min-[776px]/page:hidden"><Clock at={job.created_at} /></span>
                              </ModelName>
                            </td>
                            <td className={cn("h-10 truncate px-3", ROOM.cell)}>{personOf(job.actor_id)}</td>
                            <td className="h-10 px-3 @max-[776px]/page:py-2.5 @max-[776px]/page:pr-1 @max-[776px]/page:text-right @max-[776px]/page:align-top">
                              <JobStatus job={job} />
                              {ended(job) ? <span className="block whitespace-nowrap text-[12px] tabular-nums text-subtle-foreground @min-[776px]/page:hidden">{costOf(job)}</span> : null}
                            </td>
                            <td className={cn("h-10 whitespace-nowrap px-3 text-right tabular-nums text-muted-foreground", ROOM.ran)}>{duration(job)}</td>
                            <td className={cn("h-10 whitespace-nowrap px-3 text-right tabular-nums text-muted-foreground", ROOM.cell)}>{costOf(job)}</td>
                            <td className={cn("h-10 whitespace-nowrap px-3 text-right tabular-nums text-muted-foreground", ROOM.cell)}><Clock at={job.created_at} /></td>
                            <td className="pr-3 text-right @max-[776px]/page:pt-2 @max-[776px]/page:align-top">
                              <button type="button" aria-expanded={expanded} aria-label={`Details for job ${job.id}`} onClick={() => toggle(job.id)} className="inline-flex size-[22px] items-center justify-center rounded-full align-middle text-subtle-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring">
                                <ChevronRight aria-hidden className={cn("size-3.5 transition-transform duration-200", expanded && "rotate-90")} />
                              </button>
                            </td>
                          </tr>
                          {expanded || closing === job.id ? (
                            <tr className={cn("transition-colors duration-200", expanded && "bg-hover")}>
                              <td colSpan={7} className="p-0">
                                <Unfold open={expanded} onClosed={() => setClosing((current) => (current === job.id ? null : current))}>
                                  {/* In line with the model's name, so the row and what it opens to share an edge. */}
                                  <div className="pb-4 pl-[50px] pr-4 pt-1">
                                    <JobOpened
                                      job={job}
                                      detail={details[job.id] ?? { state: "loading" }}
                                      again={() => read(job.id)}
                                      account={accounts[job.actor_id]}
                                      agent={agents[job.id]}
                                      customer={customers[job.id]}
                                      action={can("cancel_job") && job.state === "queued" ? <Button size="sm" className={ON_OPEN_ROW} onClick={() => setAsking(job)}>Cancel</Button> : undefined}
                                      Link={Link}
                                    />
                                  </div>
                                </Unfold>
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
      <ShowMore onMore={onMore} adding={adding} shown={jobs.length === 1 ? "1 job" : `${jobs.length} jobs`} />
      {/* At the end of what there is, and nowhere before it. */}
      {reaches && !onMore ? <p className="mt-4 text-[12px] text-muted-foreground">Jobs from before {dayOf(reaches)} aren’t here. Only the newest 500 can be looked through. Download has the older ones too.</p> : null}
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
