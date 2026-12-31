"use client";

import { PROPOSALS } from "@livepeer/api-client/proposals";
import type { AgentFinding, AgentProposalChange, ServiceAlert } from "@livepeer/api-client";
import { isLeaving, Button, Sheet, cn } from "@livepeer/ui";
import { Ban, Bot, Check, Clock, Flag, KeyRound, Percent, Power, PowerOff, RotateCw, ServerCrash, TriangleAlert, UserCheck, UserRound, UserX, WalletMinimal, type LucideIcon } from "lucide-react";
import { useState, type ComponentType } from "react";

import type { ConsoleLinkProps } from "../shell/console-shell";
import { useOperatorCan } from "../shell/role";
import { span } from "./format";
import { Ago } from "./when";

/** Something that needs someone on the team, or did: wrong with the service, found by one of the team's agents, or asked for in Chat. */
export type ConsoleAlert = {
  id: string;
  title: string;
  started_at: string;
  /** When it was right again, or marked done. Null while it is open. */
  ended_at: string | null;
} & ({ from: "service"; kind: ServiceAlert["kind"]; /** Where it is dealt with. */ href: string } | { from: "agent"; finding: AgentFinding });

type Answered = { ok: true } | { ok: false; error: string };

/** What someone can answer an agent with. Closing one that proposes a change declines it. */
export interface FindingAnswers {
  close: (id: string) => Promise<Answered>;
  approve: (id: string) => Promise<Answered>;
}

/** What each kind is about, in the sidebar's own words, and its picture. */
const ABOUT: Record<ServiceAlert["kind"], { icon: LucideIcon; name: string }> = {
  engine_unreachable: { icon: ServerCrash, name: "System" },
  engine_not_ready: { icon: ServerCrash, name: "System" },
  discovery_stale: { icon: Clock, name: "System" },
  costs_not_synced: { icon: Clock, name: "System" },
  jobs_failing: { icon: TriangleAlert, name: "Jobs" },
  jobs_waiting: { icon: Clock, name: "Jobs" },
  funds_low: { icon: WalletMinimal, name: "Funding" },
  reports_waiting: { icon: Flag, name: "Reports" },
  agent_key_ending: { icon: KeyRound, name: "Team" },
};

/** Answers what an agent found, one at a time, and says why when that didn't go through. */
export function useAnswer(answers: FindingAnswers, after?: () => Promise<void>) {
  const [busy, setBusy] = useState<keyof FindingAnswers | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answer = async (how: keyof FindingAnswers, id: string): Promise<boolean> => {
    setBusy(how);
    setError(null);
    const result = await answers[how](id).catch((cause: unknown) => (isLeaving(cause) ? null : { ok: false as const, error: "That didn’t go through. Try again." }));
    if (!result) {
      setBusy(null);
      return false;
    }
    if (result.ok) await after?.();
    else setError(result.error);
    setBusy(null);
    return result.ok;
  };
  return { busy, error, answer, clear: () => setError(null) };
}

const DECIDED = { approved: "Approved", declined: "Declined", expired: "Expired", made: "On its own" } as const;

/** How something an agent posted ended: "Approved by Priya Raman 2m ago". */
function Ending({ finding, at }: { finding: AgentFinding; at: string }) {
  return <>{finding.proposal?.decision ? DECIDED[finding.proposal.decision] : "Done"} {finding.closed_by ? `by ${finding.closed_by} ` : ""}<Ago at={at} /></>;
}

const authorIcon = ({ by }: AgentFinding): LucideIcon => (by === "person" ? UserRound : Bot);

export const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const ROW = "flex w-full items-start gap-3 text-left outline-none transition-colors duration-150 hover:bg-hover focus-visible:bg-hover";

/**
 * One alert, the same in the bell's menu and on the Alerts page. What is wrong with the service leads to where it is
 * put right; what an agent found opens. An agent's words are its own, so they are plain text beside its name.
 */
export function AlertRow({ alert, Link, onOpen, onFollow, onDone, busy = false, className }: {
  alert: ConsoleAlert;
  Link: ComponentType<ConsoleLinkProps>;
  onOpen: (finding: AgentFinding) => void;
  /** Told when a link is followed, so a menu can close. */
  onFollow?: () => void;
  /** Marks it done from the row, with a tick a mouse or the keyboard finds. On a touch screen it is in the sheet alone. Left out for someone who can't. */
  onDone?: ((id: string) => void) | undefined;
  busy?: boolean;
  className?: string;
}) {
  const over = alert.ended_at !== null;
  const { icon: Icon, name } = alert.from === "agent" ? { icon: authorIcon(alert.finding), name: alert.finding.agent } : ABOUT[alert.kind];
  const proposal = alert.from === "agent" ? alert.finding.proposal : null;
  const quick = alert.from === "agent" && !proposal && !over && onDone ? onDone : null;
  const body = (
    <>
      <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", over || alert.from === "agent" ? "bg-secondary text-muted-foreground" : "bg-caution/12 text-caution")}>
        <Icon className="size-4" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("line-clamp-2 break-words text-[13px] font-medium leading-[18px]", over && "text-muted-foreground")}>{proposal ? (proposal.decision === "made" ? `${name} ${proposal.did}` : `${name} ${over ? "wanted" : "wants"} to ${proposal.asks}`) : alert.title}</span>
        <span className="mt-0.5 flex text-[12px] leading-4 text-subtle-foreground">
          <span className="truncate">{proposal ? alert.title : name}</span>
          <span className="shrink-0 whitespace-pre"> · {alert.ended_at === null ? <Ago at={alert.started_at} /> : alert.from === "agent" ? <Ending finding={alert.finding} at={alert.ended_at} /> : <>Ended <Ago at={alert.ended_at} />, after {span(Math.max(60_000, Date.parse(alert.ended_at) - Date.parse(alert.started_at)))}</>}</span>
        </span>
      </span>
      {proposal && !over ? <span aria-hidden className="shrink-0 self-center rounded-full bg-secondary px-3 py-1.5 text-[12px] font-medium leading-4 transition-colors duration-150 group-hover:bg-active">Review</span> : null}
    </>
  );
  const row = cn(ROW, className, quick && "pointer-fine:pr-12");
  return (
    <li className="group relative">
      {alert.from === "agent" ? (
        <button type="button" className={row} onClick={() => onOpen(alert.finding)}>{body}</button>
      ) : over ? (
        <div className={cn(row, "hover:bg-transparent")}>{body}</div>
      ) : (
        <Link href={alert.href} className={row} {...(onFollow ? { onClick: onFollow } : {})}>{body}</Link>
      )}
      {quick ? (
        <button
          type="button"
          aria-label={`Mark as done: ${alert.title}`}
          title="Mark as done"
          disabled={busy}
          onClick={() => quick(alert.id)}
          className="absolute right-2 top-1/2 inline-flex pointer-coarse:hidden size-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground opacity-0 outline-none transition-[background-color,color,opacity] duration-150 focus-visible:opacity-100 group-hover:opacity-100 hover:bg-active hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40"
        >
          <Check aria-hidden className="size-4" strokeWidth={1.75} />
        </button>
      ) : null}
    </li>
  );
}

/** Each change an agent can propose: its picture, and what the button that makes it says before, during and after. */
export const CHANGE: Record<AgentProposalChange, { icon: LucideIcon; ask: string; doing: string; done: string }> = {
  switch_model_off: { icon: PowerOff, ask: "Switch off", doing: "Switching off…", done: "Switched off" },
  switch_model_on: { icon: Power, ask: "Switch on", doing: "Switching on…", done: "Switched on" },
  set_markup: { icon: Percent, ask: "Set markup", doing: "Setting…", done: "Markup set" },
  suspend_account: { icon: UserX, ask: "Suspend", doing: "Suspending…", done: "Suspended" },
  resume_account: { icon: UserCheck, ask: "Resume", doing: "Resuming…", done: "Resumed" },
  add_credit: { icon: WalletMinimal, ask: "Add credit", doing: "Adding…", done: "Credit added" },
  cancel_job: { icon: Ban, ask: "Cancel job", doing: "Cancelling…", done: "Job cancelled" },
  restart_program: { icon: RotateCw, ask: "Restart", doing: "Restarting…", done: "Restarted" },
};

/** How long an answer is seen to have gone through before the sheet leaves. */
const SEEN_MS = 700;

/**
 * What an agent found, in full. One that proposes a change opens as a question in the console's words, with what the
 * change means; the agent's reasons are in a panel under its name, so they can't pass for what will happen. `finding`
 * stays while the sheet closes, so the words don't vanish before it does.
 */
export function FindingSheet({ finding, open, onOpenChange, answers }: { finding: AgentFinding | null; open: boolean; onOpenChange: (open: boolean) => void; answers: ReturnType<typeof useAnswer> }) {
  const proposal = finding?.proposal ?? null;
  const waiting = proposal !== null && !proposal.decision;
  const Mark = proposal ? CHANGE[proposal.change].icon : null;
  const Author = finding ? authorIcon(finding) : Bot;
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={proposal ? `${sentence(proposal.decision === "made" ? proposal.did : proposal.asks)}${waiting ? "?" : ""}` : (finding?.title ?? "")}
      description={waiting ? proposal.effect : undefined}
      mark={Mark ? <span className="flex size-11 items-center justify-center rounded-full bg-secondary"><Mark className="size-5" strokeWidth={1.75} /></span> : undefined}
    >
      {finding ? (
        <>
          {proposal ? (
            <div className="mt-1 rounded-card bg-muted p-4">
              <p className="flex items-center gap-2 text-caption text-muted-foreground"><Author aria-hidden className="size-4 shrink-0" strokeWidth={1.75} /><span className="truncate">{finding.agent}</span><span className="ml-auto shrink-0 text-subtle-foreground"><Ago at={finding.created_at} /></span></p>
              <p className="mt-3 break-words text-body font-medium">{finding.title}</p>
              <p className="mt-1 max-h-[32dvh] overflow-y-auto whitespace-pre-line break-words text-body text-muted-foreground">{finding.detail}</p>
            </div>
          ) : (
            <>
              <p className="-mt-3 text-caption text-muted-foreground">{finding.agent} · <Ago at={finding.created_at} /></p>
              <p className="mt-4 max-h-[45dvh] overflow-y-auto whitespace-pre-line break-words text-body">{finding.detail}</p>
            </>
          )}
          {answers.error ? <p role="alert" className="mt-4 text-caption text-destructive">{answers.error}</p> : null}
          {finding.closed_at ? <p className="mt-6 text-caption text-muted-foreground"><Ending finding={finding} at={finding.closed_at} /></p> : <Answers key={finding.id} finding={finding} answers={answers} onAnswered={() => onOpenChange(false)} />}
        </>
      ) : null}
    </Sheet>
  );
}

/** What someone can answer with. The one pressed says how it went where it was pressed, and then the sheet leaves. */
function Answers({ finding, answers: { busy, answer }, onAnswered }: { finding: AgentFinding; answers: ReturnType<typeof useAnswer>; onAnswered: () => void }) {
  const can = useOperatorCan();
  const [given, setGiven] = useState<keyof FindingAnswers | null>(null);
  const { proposal } = finding;
  const mayApprove = proposal !== null && can(PROPOSALS[proposal.change].needs);
  if (!can("close_finding")) return null;
  const button = (how: keyof FindingAnswers, words: { ask: string; doing: string; done: string }, main: boolean) => (
    <Button
      variant={main ? "primary" : "secondary"}
      disabled={busy !== null || given !== null}
      className={cn("w-full max-sm:h-11", (busy === how || given === how) && "disabled:opacity-100")}
      onClick={() => {
        void answer(how, finding.id).then((ok) => {
          if (!ok) return;
          setGiven(how);
          setTimeout(onAnswered, SEEN_MS);
        });
      }}
    >
      <span key={given === how ? "done" : busy === how ? "doing" : "ask"} aria-live="polite" className="inline-flex items-center gap-2 transition-[opacity,transform] duration-200 ease-out-expo starting:translate-y-1 starting:opacity-0">
        {given === how ? <><Check aria-hidden strokeWidth={2} />{words.done}</> : busy === how ? words.doing : words.ask}
      </span>
    </Button>
  );
  if (!proposal) return <div className="mt-6 sm:ml-auto sm:w-40">{button("close", { ask: "Mark as done", doing: "Marking…", done: "Done" }, true)}</div>;
  return (
    <div className="mt-6">
      {mayApprove ? null : <p className="mb-3 text-caption text-muted-foreground">Only an owner can approve this.</p>}
      <div className={cn("grid gap-2", mayApprove && "grid-cols-2")}>
        {button("close", { ask: "Decline", doing: "Declining…", done: "Declined" }, false)}
        {mayApprove ? button("approve", CHANGE[proposal.change], true) : null}
      </div>
    </div>
  );
}
