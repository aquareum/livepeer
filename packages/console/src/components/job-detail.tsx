"use client";

import { costClasses, giveBack, ranMs, resultHold, waitedMs, wasCancelled, whatHappened, type EngineJob, type OperatorJobDetail } from "@livepeer/api-client";
import { Button, cn } from "@livepeer/ui";
import { ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";

import { host, span, usd } from "./format";
import { Waited, When } from "./when";

/** What a job's row holds while its detail is on its way, and after. */
export type DetailState = { state: "loading" } | { state: "failed" } | { state: "read"; detail: OperatorJobDetail };

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words font-mono text-foreground">{children}</dd>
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

/** Where a failed job's fee stands, and the way to give it back where nobody else will. Nothing while nothing was paid. */
function FeeStands({ detail, account }: { detail: OperatorJobDetail; account: ReactNode }) {
  switch (giveBack(detail.outcome, detail.cost)) {
    case "given":
      return <>The fee was given back <When at={detail.outcome?.given_back_at} />.</>;
    case "due":
      return <>The fee is given back once the cost is final.</>;
    case "operator":
      return account ? <>To give the fee back, top up {account}.</> : <>The fee isn’t given back by itself.</>;
    case "not":
      return <>The fee wasn’t given back.</>;
    case null:
      return null;
  }
}

/** A line that hasn't arrived yet, as tall as the one it becomes. */
const breathing = <span aria-hidden className="inline-block h-3 w-48 animate-pulse rounded-[3px] bg-foreground/10" />;

export interface JobOpenedProps {
  job: EngineJob;
  detail: DetailState;
  /** Asks for the detail again after it couldn't be read. */
  again: () => void;
  /** Who ran it, as a link to where their account is looked after. Null where there is no such page. */
  account: ReactNode;
  /** The team's agent looking into it now. */
  agent: string | undefined;
  /** What can be done about it here. */
  action?: ReactNode;
}

/**
 * What a job's row opens to: what happened, in a sentence, and what to do about it. Everything else is one more press
 * away. Never what was asked for or made, and no way to either.
 */
export function JobOpened({ job, detail, again, account, agent, action }: JobOpenedProps) {
  const [technical, setTechnical] = useState(false);
  const failed = job.state === "failed" || job.state === "uncertain";
  const fee = !failed || wasCancelled(job) ? null : detail.state === "loading" ? breathing : detail.state === "read" ? <FeeStands detail={detail.detail} account={account} /> : null;
  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 text-[13px] leading-5">
          <p className="text-foreground">{whatHappened(job)}</p>
          {fee ? <p className="text-muted-foreground">{fee}</p> : null}
          {detail.state === "failed" ? <p role="status" className="text-muted-foreground">Its cost couldn’t be read. <button type="button" onClick={again} className="text-foreground underline underline-offset-2">Try again</button></p> : null}
          {agent ? <p className="text-muted-foreground">{agent} is looking into this.</p> : null}
        </div>
        {action}
      </div>
      <Button size="sm" variant="ghost" className="-ml-3" aria-expanded={technical} onClick={() => setTechnical(!technical)}>
        Technical details<ChevronRight className={cn("transition-transform duration-200", technical && "rotate-90")} />
      </Button>
      {technical ? <Technical job={job} detail={detail.state === "read" ? detail.detail : null} /> : null}
    </div>
  );
}

function Technical({ job, detail }: { job: EngineJob; detail: OperatorJobDetail | null }) {
  const waited = waitedMs(job, 0);
  const ran = ranMs(job);
  const classes = detail?.cost ? costClasses(detail.cost) : [];
  const ended = job.state !== "queued" && job.state !== "running";
  return (
    <dl className="grid w-full grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 pb-1 text-[12px]">
      <Fact term="Job id">{job.id}</Fact>
      <Fact term="Model id">{job.app}</Fact>
      <Fact term="Run">{job.mode === "immediate" ? "at once" : "in the queue"}</Fact>
      {job.mode === "async" ? <Fact term="Waited">{job.state === "queued" ? <Waited since={job.created_at} /> : waited === null ? "—" : span(waited)}</Fact> : null}
      {ran === null ? null : <Fact term="Ran">{span(ran)}</Fact>}
      {ended ? <Fact term="Result"><Result job={job} /></Fact> : null}
      {detail ? <Fact term="Cost"><Cost job={job} detail={detail} />{classes.length > 0 ? ` (${classes.join(", ").replace(/_/g, " ")})` : ""}</Fact> : null}
      {job.failure && !wasCancelled(job) ? <Fact term="Error">{job.failure.kind}: {job.failure.message}</Fact> : null}
      {job.attempts.map((attempt) => (
        <Fact key={attempt.number} term={job.attempts.length > 1 ? `Attempt ${attempt.number}` : "GPU operator"}>
          {[
            attempt.orchestrator_url ? host(attempt.orchestrator_url) : "none",
            attempt.status_code ? `${attempt.outcome} ${attempt.status_code}` : attempt.outcome,
            attempt.timings?.response_ms ? span(attempt.timings.response_ms) : null,
            attempt.payment_sent ? "paid" : "unpaid",
          ].filter((part) => part !== null).join(" · ")}
        </Fact>
      ))}
    </dl>
  );
}
