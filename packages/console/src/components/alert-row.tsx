"use client";

import { PROPOSALS } from "@livepeer/api-client/proposals";
import type { AgentFinding, ServiceAlert } from "@livepeer/api-client";
import { Button, Sheet, cn } from "@livepeer/ui";
import { Bot, Check, Clock, Flag, KeyRound, ServerCrash, TriangleAlert, WalletMinimal, type LucideIcon } from "lucide-react";
import { useState, type ComponentType } from "react";

import type { ConsoleLinkProps } from "../shell/console-shell";
import { useOperatorCan } from "../shell/role";
import { span } from "./format";
import { Ago } from "./when";

/** Something that needs someone on the team, or did: wrong with the service, or found by one of the team's agents. */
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
    const result = await answers[how](id).catch(() => ({ ok: false as const, error: "That didn’t go through. Try again." }));
    if (result.ok) await after?.();
    else setError(result.error);
    setBusy(null);
    return result.ok;
  };
  return { busy, error, answer, clear: () => setError(null) };
}

const DECIDED = { approved: "Approved", declined: "Declined", expired: "Expired, nobody answered" } as const;

/** How something an agent posted ended: "Approved by Priya Raman 2m ago". */
function Ending({ finding, at }: { finding: AgentFinding; at: string }) {
  return <>{finding.proposal?.decision ? DECIDED[finding.proposal.decision] : "Done"} {finding.closed_by ? `by ${finding.closed_by} ` : ""}<Ago at={at} /></>;
}

const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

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
  const { icon: Icon, name } = alert.from === "agent" ? { icon: Bot, name: alert.finding.agent } : ABOUT[alert.kind];
  const proposal = alert.from === "agent" ? alert.finding.proposal : null;
  const quick = alert.from === "agent" && !proposal && !over && onDone ? onDone : null;
  const body = (
    <>
      <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", over || alert.from === "agent" ? "bg-secondary text-muted-foreground" : "bg-caution/12 text-caution")}>
        <Icon className="size-4" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("line-clamp-2 break-words text-[13px] font-medium leading-[18px]", over && "text-muted-foreground")}>{proposal ? `${name} ${over ? "wanted" : "wants"} to ${proposal.asks}` : alert.title}</span>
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

/**
 * What an agent found, in full, and what it wants to do about it. The change is in the console's words and comes first;
 * the agent's own are under it, so what it says can't pass for what will happen. `finding` stays while the sheet
 * closes, so the words don't vanish before it does.
 */
export function FindingSheet({ finding, open, onOpenChange, answers }: { finding: AgentFinding | null; open: boolean; onOpenChange: (open: boolean) => void; answers: ReturnType<typeof useAnswer> }) {
  const can = useOperatorCan();
  const proposal = finding?.proposal ?? null;
  const { busy, error, answer } = answers;
  const give = (how: keyof FindingAnswers) => () => void (finding && answer(how, finding.id).then((ok) => ok && onOpenChange(false)));
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={proposal ? sentence(proposal.asks) : (finding?.title ?? "")} description={proposal && !proposal.decision ? proposal.effect : undefined}>
      {finding ? (
        <>
          <div className={cn(proposal ? "rounded-card bg-secondary p-4" : "-mt-3")}>
            <p className="text-caption text-muted-foreground">{finding.agent} · <Ago at={finding.created_at} /></p>
            {proposal ? <p className="mt-2 break-words text-body font-medium">{finding.title}</p> : null}
            <p className={cn("max-h-[45dvh] overflow-y-auto whitespace-pre-line break-words text-body", proposal ? "mt-1 max-h-[32dvh] text-muted-foreground" : "mt-4")}>{finding.detail}</p>
          </div>
          {error ? <p role="alert" className="mt-3 text-caption text-destructive">{error}</p> : null}
          {finding.closed_at ? (
            <p className="mt-6 text-caption text-muted-foreground"><Ending finding={finding} at={finding.closed_at} /></p>
          ) : !can("close_finding") ? null : proposal ? (
            <div className="mt-6 flex items-center justify-end gap-2">
              {can(PROPOSALS[proposal.change].needs) ? null : <p className="mr-auto text-caption text-muted-foreground">Only an owner can approve this.</p>}
              <Button disabled={busy !== null} onClick={give("close")}>{busy === "close" ? "Declining…" : "Decline"}</Button>
              {can(PROPOSALS[proposal.change].needs) ? <Button variant="primary" disabled={busy !== null} onClick={give("approve")}>{busy === "approve" ? "Approving…" : "Approve"}</Button> : null}
            </div>
          ) : (
            <div className="mt-6 flex justify-end">
              <Button variant="primary" disabled={busy !== null} onClick={give("close")}>{busy ? "Marking…" : "Mark as done"}</Button>
            </div>
          )}
        </>
      ) : null}
    </Sheet>
  );
}
