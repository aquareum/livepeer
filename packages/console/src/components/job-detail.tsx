"use client";

import { costClasses, giveBack, ranMs, resultHold, waitedMs, type EngineJob, type OperatorJobDetail } from "@livepeer/api-client";
import { Button, cn } from "@livepeer/ui";
import type { ReactNode } from "react";

import { span, usd } from "./format";
import { Waited, When } from "./when";

/** What a job's row holds while its detail is on its way, and after. */
export type DetailState = { state: "loading" } | { state: "failed" } | { state: "read"; detail: OperatorJobDetail };

function Fact({ term, children, className }: { term: string; children: ReactNode; className?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-subtle-foreground">{term}</dt>
      <dd className={cn("mt-0.5 font-mono text-[12px] text-foreground", className)}>{children}</dd>
    </div>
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

function GivenBack({ detail }: { detail: OperatorJobDetail }) {
  switch (giveBack(detail.outcome, detail.cost)) {
    case "given":
      return <Fact term="Fee given back"><When at={detail.outcome?.given_back_at} /></Fact>;
    case "due":
      return <Fact term="Fee given back">waiting for the final cost</Fact>;
    case "operator":
      return <Fact term="Fee given back">no, yours to decide</Fact>;
    case "not":
      return <Fact term="Fee given back">no</Fact>;
    case null:
      return null;
  }
}

/**
 * A job's facts: how it was run, how long it waited and ran, where its answer is, and what it cost. Never what
 * was asked for or made, and no way to either. The last three are asked for when the row opens.
 */
export function JobFacts({ job, detail, again }: { job: EngineJob; detail: DetailState; again: () => void }) {
  const waited = waitedMs(job, 0);
  const ran = ranMs(job);
  const asked = detail.state === "read" ? detail.detail : null;
  const classes = asked?.cost ? costClasses(asked.cost) : [];
  const breathing = <span aria-hidden className="inline-block h-3 w-16 animate-pulse rounded-[3px] bg-foreground/10" />;
  return (
    <>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2.5 sm:flex sm:flex-wrap sm:gap-x-10" aria-busy={detail.state === "loading"}>
        <Fact term="Run">{job.mode === "immediate" ? "at once" : job.mode}</Fact>
        {job.mode === "async" ? <Fact term="Waited">{job.state === "queued" ? <Waited since={job.created_at} /> : waited === null ? "—" : span(waited)}</Fact> : null}
        {ran === null ? null : <Fact term="Ran">{span(ran)}</Fact>}
        {job.state === "queued" || job.state === "running" ? null : <Fact term="Result"><Result job={job} /></Fact>}
        {detail.state === "failed" ? null : <Fact term="Cost">{asked ? <Cost job={job} detail={asked} /> : breathing}</Fact>}
        {detail.state === "loading" ? <Fact term="Cost class">{breathing}</Fact> : classes.length > 0 ? <Fact term="Cost class">{classes.join(", ").replace(/_/g, " ")}</Fact> : null}
        {asked ? <GivenBack detail={asked} /> : null}
      </dl>
      {detail.state === "failed" ? (
        <p role="status" className="mt-2 flex items-center gap-2 text-[12px] text-muted-foreground">
          What it cost couldn’t be read.
          <Button size="sm" variant="ghost" onClick={again}>Try again</Button>
        </p>
      ) : null}
    </>
  );
}
