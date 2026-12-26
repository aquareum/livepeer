"use client";

import { costClasses, giveBack, ranMs, resultHold, waitedMs, wasCancelled, whatHappened, type EngineJob, type OperatorJobDetail } from "@livepeer/api-client";
import { Button, cn } from "@livepeer/ui";
import { Check, ChevronDown, Copy } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";

import { host, span, usd } from "./format";
import { Unfold } from "./unfold";
import { Waited, When } from "./when";

/** What a job's row holds while its detail is on its way, and after. */
export type DetailState = { state: "loading" } | { state: "failed" } | { state: "read"; detail: OperatorJobDetail };

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words text-foreground max-md:mb-3 max-md:mt-0.5">{children}</dd>
    </>
  );
}

function Result({ job }: { job: EngineJob }) {
  const hold = resultHold(job, Date.now());
  const until = job.result?.expires_at;
  if (hold === "held") return until ? <>held until <When at={until} /></> : <>held with the job</>;
  if (hold === "dropped") return <>dropped <When at={until} /></>;
  if (hold === "not_kept") return job.mode === "immediate" ? <>answered at once, not kept</> : <>too large to keep</>;
  return <>none</>;
}

function Cost({ job, detail }: { job: EngineJob; detail: OperatorJobDetail }) {
  const { cost } = detail;
  // The engine calls a waiting job's cost pending, since it may yet pay.
  if (job.state === "queued") return <>nothing yet</>;
  if (!cost) return <>couldn’t be read</>;
  if (cost.status === "none") return <>nothing</>;
  if (cost.status === "pending") return <>not final yet</>;
  return <>{cost.fees.fee_usd === null ? `${cost.fees.fee_eth} ETH` : usd(cost.fees.fee_usd, 4)}</>;
}

/** Where a failed job's fee stands. Nothing while nothing was paid. */
function FeeStands({ detail }: { detail: OperatorJobDetail }) {
  switch (giveBack(detail.outcome, detail.cost)) {
    case "given":
      return <>The fee was given back <When at={detail.outcome?.given_back_at} />.</>;
    case "due":
      return <>The fee is given back once the cost is final.</>;
    case "operator":
      return <>The fee hasn’t been given back.</>;
    case "not":
      return <>The fee wasn’t given back.</>;
    case null:
      return null;
  }
}

/** A line that hasn't arrived yet, as tall as the one it becomes. */
const breathing = <span aria-hidden className="inline-block h-3 w-44 animate-breathe rounded-full bg-foreground/10 align-middle" />;

/** A button on the lighter ground of an open row, where the usual grey one would sink in. */
export const ON_OPEN_ROW = "bg-foreground/10 text-foreground hover:bg-foreground/15";

export interface JobOpenedProps {
  job: EngineJob;
  detail: DetailState;
  /** Asks for the detail again after it couldn't be read. */
  again: () => void;
  /** Where whoever ran it is looked after, which is where a fee is given back. Undefined where there is no such page. */
  account: string | undefined;
  /** The team's agent looking into it now. */
  agent: string | undefined;
  /** What can be done about it here. */
  action?: ReactNode;
  Link: ComponentType<{ href: string; className?: string; children: ReactNode }>;
}

/**
 * What a job's row opens to: what happened, in a sentence, and the one thing to do about it. How it got there is one more
 * press away. Never what was asked for or made, and no way to either.
 */
export function JobOpened({ job, detail, again, account, agent, action, Link }: JobOpenedProps) {
  const [closer, setCloser] = useState(false);
  const failed = (job.state === "failed" || job.state === "uncertain") && !wasCancelled(job);
  const read = detail.state === "read" ? detail.detail : null;
  const owed = failed && account && read && giveBack(read.outcome, read.cost) === "operator";
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <p className="text-[15px] font-medium leading-[22px] tracking-[-0.01em] text-foreground">{whatHappened(job)}</p>
          {failed && detail.state === "loading" ? <p className="text-[13px] leading-5">{breathing}</p> : null}
          {failed && read ? <p className="text-[13px] leading-5 text-muted-foreground"><FeeStands detail={read} /></p> : null}
          {detail.state === "failed" ? <p role="status" className="text-[13px] leading-5 text-muted-foreground">Its cost couldn’t be read. <button type="button" onClick={again} className="text-foreground underline underline-offset-2">Try again</button></p> : null}
          {agent ? <p className="text-[13px] leading-5 text-muted-foreground">{agent} is looking into this.</p> : null}
        </div>
        <div className={cn("flex items-center gap-1.5 max-md:flex-row-reverse", !owed && !action && "max-md:-ml-3")}>
          <Button size="sm" variant="ghost" aria-expanded={closer} onClick={() => setCloser(!closer)}>
            Details<ChevronDown className={cn("transition-transform duration-300 ease-out-expo", closer && "rotate-180")} />
          </Button>
          {owed ? <Button size="sm" className={ON_OPEN_ROW} asChild><Link href={account}>Give it back</Link></Button> : null}
          {action}
        </div>
      </div>
      <Unfold open={closer}>
        <div className="flex flex-col gap-5 pt-5">
          <Journey job={job} />
          <Closer job={job} detail={read} />
        </div>
      </Unfold>
    </div>
  );
}

interface Stop {
  name: string;
  when: ReactNode;
  tone?: "good" | "bad" | "now";
}

/** The way a job went, stop by stop: asked for, started, and how it ended. */
function stops(job: EngineJob): Stop[] {
  const waited = waitedMs(job, 0);
  const ran = ranMs(job);
  const asked: Stop = { name: "Asked for", when: <When at={job.created_at} /> };
  if (job.state === "queued") return [asked, { name: "Waiting", when: <Waited since={job.created_at} />, tone: "now" }];
  const started: Stop[] = job.mode === "async" && job.started_at && waited !== null ? [{ name: "Started", when: `after ${span(waited)}` }] : [];
  if (job.state === "running") return [asked, ...started, { name: "Running", when: <Waited since={job.started_at ?? job.created_at} />, tone: "now" }];
  if (wasCancelled(job)) return [asked, { name: "Cancelled", when: waited === null ? "—" : `after ${span(waited)}` }];
  const took = ran === null ? "—" : `${started.length > 0 ? "" : "after "}${span(ran)}${started.length > 0 ? " later" : ""}`;
  return [asked, ...started, job.state === "succeeded" ? { name: "Finished", when: took, tone: "good" } : { name: job.state === "uncertain" ? "No result" : "Failed", when: took, tone: "bad" }];
}

function Journey({ job }: { job: EngineJob }) {
  const way = stops(job);
  return (
    <ol className="flex max-w-[560px] max-md:flex-col">
      {way.map(({ name, when, tone }, index) => {
        const last = index === way.length - 1;
        return (
          // Along the row where there is room, and down it on a phone.
          <li key={name} className={cn("flex min-w-0 max-md:gap-3 md:flex-col md:gap-2", !last && "md:flex-1")}>
            <span aria-hidden className="flex shrink-0 items-center gap-1.5 max-md:w-2 max-md:flex-col max-md:pt-[5px] md:h-2">
              <span className={cn("size-2 shrink-0 rounded-full", tone === "good" ? "bg-brand" : tone === "bad" ? "bg-destructive" : tone === "now" ? "animate-breathe bg-foreground" : "bg-foreground/25")} />
              {last ? null : <span className="flex-1 bg-foreground/12 max-md:w-px md:mr-1.5 md:h-px" />}
            </span>
            <span className={cn("flex flex-1 leading-[18px] max-md:items-baseline max-md:justify-between max-md:gap-3 md:flex-col", !last && "max-md:pb-3")}>
              <span className="text-[13px] text-foreground">{name}</span>
              <span className="whitespace-nowrap text-[12px] tabular-nums text-muted-foreground">{when}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** What someone looking into it needs: who had it, the engine's own error, what it cost, and its id to copy. */
function Closer({ job, detail }: { job: EngineJob; detail: OperatorJobDetail | null }) {
  const classes = detail?.cost ? costClasses(detail.cost) : [];
  return (
    <dl className="grid gap-x-6 text-[13px] leading-[18px] md:grid-cols-[auto_minmax(0,1fr)] md:gap-y-2">
      {job.attempts.map((attempt) => (
        <Fact key={attempt.number} term={job.attempts.length > 1 ? `Attempt ${attempt.number}` : "GPU operator"}>
          {attempt.orchestrator_url ? host(attempt.orchestrator_url) : "None"}
          <span className="text-muted-foreground"> · {attempt.payment_sent ? "paid" : "not paid"}{job.attempts.length > 1 ? ` · ${attempt.outcome}${attempt.status_code ? ` ${attempt.status_code}` : ""}` : ""}</span>
        </Fact>
      ))}
      {job.failure && !wasCancelled(job) ? <Fact term="Error"><span className="font-mono text-[12px]">{job.failure.message}</span> <span className="text-muted-foreground">({job.failure.kind.replace(/_/g, " ")})</span></Fact> : null}
      {job.state === "succeeded" ? <Fact term="Result"><Result job={job} /></Fact> : null}
      {detail && job.state !== "queued" ? <Fact term="Cost"><Cost job={job} detail={detail} />{classes.length > 0 ? <span className="text-muted-foreground"> · {classes.join(", ").replace(/_/g, " ")}</span> : null}</Fact> : null}
      <Fact term="Model"><span className="font-mono text-[12px]">{job.app}</span></Fact>
      <Fact term="Job id"><CopyId id={job.id} /></Fact>
    </dl>
  );
}

function CopyId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button type="button" aria-label={copied ? "Copied" : "Copy job id"} onClick={() => void copy()} className="group/copy inline-flex max-w-full items-start gap-1.5 text-left font-mono text-[12px]">
      <span className="min-w-0 break-all">{id}</span>
      <span aria-hidden className="mt-[3px] shrink-0 text-muted-foreground transition-colors duration-150 group-hover/copy:text-foreground [&_svg]:size-3">{copied ? <Check /> : <Copy />}</span>
    </button>
  );
}
