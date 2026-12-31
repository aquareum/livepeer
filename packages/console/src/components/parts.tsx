import { LONG_WAIT_S, wasCancelled, type DataSource, type EngineHealth, type EngineJob } from "@livepeer/api-client";
import { makes } from "@livepeer/api-client/makes";
import { Badge, cn, MakesIcon, Popover, PopoverContent, PopoverTrigger, Tooltip } from "@livepeer/ui";
import { Info } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { AskButton } from "../chat/ask-button";
import { count, label, usd, wait } from "./format";
import { Waited } from "./when";

/** A console page: dense header, optional actions, content. */
export function ConsolePage({ title, description, actions, ask, sources, note, narrow = false, children }: {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** What someone could ask the chat about this page. With any, it can be opened beside it. */
  ask?: ReadonlyArray<string>;
  /** Where this view's data comes from. Shown beside the title in development, and to nobody on a running instance. */
  sources?: ReadonlyArray<{ name: string; source: DataSource }>;
  /** What someone should know about the whole view, such as what is simulated. Shown from a mark beside the title. */
  note?: ReactNode;
  /** For a page of short lines, so what is at each end of one stays close together. */
  narrow?: boolean;
  children: ReactNode;
}) {
  const tagged = process.env.NODE_ENV === "development" && sources && sources.length > 0 ? sources : null;
  const live = tagged?.filter((entry) => entry.source === "live").length ?? 0;
  return (
    <div className="@container/page mx-auto w-full max-w-[1280px] px-4 pb-12 pt-5 md:px-6">
      <div className={cn(narrow && "max-w-[720px]")}>
        <header className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="console-title">{title}</h1>
              {tagged ? (
                <Tooltip
                  side="bottom"
                  className="max-w-[320px]"
                  content={
                    <div className="flex flex-col gap-2 py-0.5">
                      {note ? <p>{note}</p> : null}
                      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 font-mono text-[11px]">
                        {tagged.map((entry) => (
                          <Fragment key={entry.name}>
                            <dt className="text-muted-foreground">{entry.name}</dt>
                            <dd className={entry.source === "live" ? "text-brand" : "text-subtle-foreground"}>{entry.source}</dd>
                          </Fragment>
                        ))}
                      </dl>
                    </div>
                  }
                >
                  <button type="button" className="group cursor-help rounded-full outline-none focus-visible:ring-1 focus-visible:ring-ring" aria-label={`Data sources${note ? " and what is simulated" : ""}`}>
                    <Badge tone={live > 0 ? "live" : "neutral"} className="gap-1 font-mono">
                      {live === tagged.length ? "live" : live === 0 ? "mock" : "live + mock"}
                      {/* Says there is more to read; brightens when it's about to open. */}
                      <Info aria-hidden className="size-3 opacity-50 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                    </Badge>
                  </button>
                </Tooltip>
              ) : note ? (
                // Pressed, not hovered: it can be a warning, and a tooltip never opens on touch.
                <Popover>
                  <PopoverTrigger asChild>
                    <button type="button" className="group rounded-full p-1 outline-none focus-visible:ring-1 focus-visible:ring-ring" aria-label={`About ${title}`}>
                      <Info aria-hidden className="size-3.5 text-subtle-foreground transition-colors group-hover:text-foreground group-data-[state=open]:text-foreground" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="max-w-[320px] px-3 py-2 text-[12px] leading-[17px]">{note}</PopoverContent>
                </Popover>
              ) : null}
            </div>
          </div>
          {actions || ask ? <div className="flex shrink-0 items-center gap-2 md:-my-1">{actions}{ask ? <AskButton ideas={ask} /> : null}</div> : null}
          {description ? <div className="basis-full"><p className="max-w-[96ch] text-pretty text-[13px] text-muted-foreground">{description}</p></div> : null}
        </header>
        {children}
      </div>
    </div>
  );
}

/** A headline figure. `about` is a sentence or two on what the figure counts, shown from an info mark beside the label. */
export function Stat({ label, value, hint, meter, tone, about }: { label: string; value: ReactNode; hint?: ReactNode; meter?: ReactNode; tone?: "positive" | "negative" | undefined; about?: string | undefined }) {
  return (
    <div className="rounded-card border border-hairline bg-card px-4 py-3">
      <p className="flex items-center gap-1 text-[12px] text-subtle-foreground">
        {label}
        {about ? (
          <Tooltip content={about}>
            <button type="button" aria-label={`About ${label}`} className="inline-flex size-4 items-center justify-center rounded-full opacity-60 outline-none transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring">
              <Info aria-hidden className="size-3" />
            </button>
          </Tooltip>
        ) : null}
      </p>
      <p className={cn("mt-1 text-[22px] font-semibold leading-7 tabular-nums tracking-[-0.01em]", tone === "positive" && "text-brand", tone === "negative" && "text-destructive")}>{value}</p>
      {hint ? <p className="mt-0.5 text-[12px] text-subtle-foreground">{hint}</p> : null}
      {meter ? <div className="mt-2">{meter}</div> : null}
    </div>
  );
}

export function Panel({ title, description, actions, children, className }: { title: string; description?: string | undefined; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("mb-6", className)}>
      <div className={cn("mb-2 flex justify-between gap-4", description ? "items-end" : "items-center")}>
        <div>
          <h2 className="text-[13px] font-semibold">{title}</h2>
          {description ? <p className="text-[12px] text-muted-foreground">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

const STATUS_TONE: Record<string, "neutral" | "live" | "caution" | "warn"> = {
  succeeded: "neutral",
  delivered: "neutral",
  active: "live",
  running: "live",
  ready: "live",
  ok: "live",
  paid: "neutral",
  allowed: "neutral",
  queued: "neutral",
  pending: "neutral",
  paused: "caution",
  expired: "warn",
  failed: "warn",
  uncertain: "warn",
  revoked: "warn",
  revoked_by_operator: "warn",
  suspended: "warn",
  exhausted: "warn",
  blocked: "warn",
  refused: "warn",
  not_reaching: "warn",
  refunded: "neutral",
  failed_after_payment: "warn",
};

const DONE = new Set(["succeeded", "delivered", "paid"]);

export function Status({ value }: { value: string }) {
  return DONE.has(value) ? <Done>{value}</Done> : <Badge tone={STATUS_TONE[value] ?? "neutral"}>{value.replace(/_/g, " ")}</Badge>;
}

/** Ended well. Words and not a pill, since most of a list is these and the ones that aren't have to stand out. */
export const Done = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap text-[12px] text-subtle-foreground">{children}</span>;

/** An amount in a list. One of less than a cent says only that, with the exact figure on hover, so a column can be read down. */
export function Amount({ value }: { value: number | string | null | undefined }) {
  const amount = Number(value ?? 0);
  if (amount === 0) return <span className="text-subtle-foreground">{usd(0)}</span>;
  if (Math.abs(amount) >= 0.01) return <>{usd(amount)}</>;
  // A loss of less than a cent is nothing worth reading as one.
  return <Tooltip content={<span className="tabular-nums">{usd(amount)}</span>}><span className="text-subtle-foreground">{amount < 0 ? usd(0) : "under $0.01"}</span></Tooltip>;
}

/** A model in a list: what it makes, then its name, which the caller may have made a link. */
export function ModelName({ app, children }: { app: string; children?: ReactNode }) {
  return <span className="flex items-center gap-2.5"><MakesIcon makes={makes(app)} /><span className="min-w-0">{children ?? label(app)}</span></span>;
}

/** How much of something is left. The figure beside it says the same, so it is only for show. */
export function Meter({ left, of, tone = "good" }: { left: number; of: number; tone?: "good" | "caution" | "bad" }) {
  const share = of > 0 ? Math.min(1, Math.max(0, left / of)) : 0;
  return (
    <span aria-hidden className="block h-1 w-full overflow-hidden rounded-full bg-foreground/10">
      <span className={cn("block h-full rounded-full", tone === "good" && "bg-brand", tone === "caution" && "bg-caution", tone === "bad" && "bg-destructive")} style={{ width: `${share * 100}%` }} />
    </span>
  );
}

/**
 * Where a job stands. One that is queued is waiting, with how long; `uncertain` is the engine's word for one it
 * can't say the end of, which is said in full; and one someone ended while it waited didn't fail.
 */
export function JobStatus({ job }: { job: Pick<EngineJob, "state" | "attempts" | "failure" | "created_at"> }) {
  if (job.state === "queued") return <Badge className="whitespace-nowrap">waiting <span className="tabular-nums"><Waited since={job.created_at} /></span></Badge>;
  if (wasCancelled(job)) return <Badge>cancelled</Badge>;
  if (job.state !== "uncertain") return <Status value={job.state} />;
  return <Badge tone="warn" className="whitespace-nowrap">{wasPaid(job) ? "paid, no result" : "outcome not known"}</Badge>;
}

/** How many jobs are waiting and how long the oldest has, in red once that is too long: the queue isn't being drained. */
export function Queue({ health }: { health: Pick<EngineHealth, "queued_jobs" | "oldest_queued_s"> }) {
  const { queued_jobs: queued, oldest_queued_s: oldest } = health;
  if (oldest === null || oldest === undefined) return <>{count(queued ?? 0)}</>;
  return <span className={cn(oldest >= LONG_WAIT_S && "text-destructive")}>{count(queued)}, oldest {wait(oldest * 1000)}</span>;
}

/** Whether any runner was paid for a job. */
const wasPaid = (job: Pick<EngineJob, "attempts">): boolean => job.attempts.some((attempt) => attempt.payment_sent);

/** A short notice inside a view, such as why a panel is empty. Page-wide caveats go in ConsolePage's note. */
export function GapNote({ children, className }: { children: ReactNode; className?: string }) {
  // A caption, not a box: quieter than the data it qualifies.
  return (
    <p className={cn("mb-4 flex max-w-[80ch] gap-2 text-[12px] leading-[18px] text-muted-foreground", className)}>
      <Info aria-hidden className="mt-0.5 size-3.5 shrink-0 text-subtle-foreground" />
      <span>{children}</span>
    </p>
  );
}
