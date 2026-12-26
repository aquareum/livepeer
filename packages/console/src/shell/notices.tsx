"use client";

import type { AgentFinding } from "@livepeer/api-client";
import { Button, Popover, PopoverClose, PopoverContent, PopoverTrigger, Sheet, cn } from "@livepeer/ui";
import { Bell, Bot, Check, CircleAlert } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";

import { Ago } from "../components/when";
import type { ConsoleLinkProps } from "./console-shell";
import { useOperatorCan } from "./role";

/** What needs someone right now, and what the agents on the team found. */
export interface ConsoleNotices {
  /** What is wrong with the service. Each goes by itself once it is put right. */
  attention: ReadonlyArray<{ kind: string; message: string; href: string }>;
  /** Found by agents and not dealt with yet, newest first. */
  open: ReadonlyArray<AgentFinding>;
  /** Found by agents and marked done, newest first. */
  done: ReadonlyArray<AgentFinding>;
}

export interface NoticesProps {
  read: () => Promise<ConsoleNotices>;
  close: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

/** How often the bell is brought up to date while the console is on screen. */
const EVERY_MS = 60_000;

/** The notices, asked for as the console opens, every minute it is on screen, and when it is looked at again. The last answer stays while one fails. */
export function useNotices(read: NoticesProps["read"] | null): { notices: ConsoleNotices | null; failed: boolean; reload: () => Promise<void> } {
  const [notices, setNotices] = useState<ConsoleNotices | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(async () => {
    if (!read) return;
    const asked = ++latest.current;
    const answer = await read().catch(() => null);
    if (asked !== latest.current) return;
    setFailed(answer === null);
    if (answer) setNotices(answer);
  }, [read]);
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === "visible") void reload();
    };
    look();
    const timer = setInterval(look, EVERY_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [reload]);
  return { notices, failed, reload };
}

const ROW = "flex w-full items-start gap-2.5 rounded-field px-2 py-2 text-left text-[13px] leading-[18px] outline-none transition-colors duration-150 hover:bg-hover focus-visible:bg-hover";
const LEAD = "mt-px size-4 shrink-0 text-muted-foreground";

/**
 * The bell, on every page of the console, with how many things need someone. An agent's words are its own and may
 * repeat a stranger's, so they are plain text under its name: nothing in them is a link.
 */
export function NoticesBell({ notices, failed, reload, close, Link, side = "top", align = "end" }: { notices: ConsoleNotices | null; failed: boolean; reload: () => Promise<void>; close: NoticesProps["close"]; Link: ComponentType<ConsoleLinkProps>; side?: "top" | "bottom"; align?: "start" | "end" }) {
  const mayClose = useOperatorCan()("close_finding");
  const [open, setOpen] = useState(false);
  const [showDone, setShowDone] = useState(false);
  /** Kept while its sheet closes, so the words don't vanish before it does. */
  const [finding, setFinding] = useState<AgentFinding | null>(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const attention = notices?.attention ?? [];
  const found = notices?.open ?? [];
  const done = notices?.done ?? [];
  const count = attention.length + found.length;

  const openFinding = (next: AgentFinding) => {
    setError(null);
    setFinding(next);
    setOpen(false);
    setReading(true);
  };
  const markDone = async (id: string) => {
    setBusy(true);
    setError(null);
    const result = await close(id).catch(() => ({ ok: false as const, error: "That didn’t go through. Try again." }));
    if (result.ok) {
      await reload();
      setReading(false);
    } else setError(result.error);
    setBusy(false);
  };
  const row = (entry: AgentFinding, Icon: typeof Bot) => (
    <li key={entry.id}>
      <button type="button" className={ROW} onClick={() => openFinding(entry)}>
        <Icon aria-hidden className={LEAD} strokeWidth={1.75} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words">{entry.title}</span>
          <span className="block truncate text-[12px] text-subtle-foreground">{entry.agent}, <Ago at={entry.created_at} /></span>
        </span>
      </button>
    </li>
  );

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setShowDone(false);
          if (next) void reload();
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={count === 0 ? "Notifications" : `Notifications, ${count} open`}
            className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-[background-color,color,transform] duration-200 hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.96] data-[state=open]:bg-hover data-[state=open]:text-foreground"
          >
            <Bell aria-hidden className="size-4" strokeWidth={1.75} />
            {count > 0 ? <span aria-hidden className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-semibold leading-none tabular-nums text-background">{count > 9 ? "9+" : count}</span> : null}
          </button>
        </PopoverTrigger>
        <PopoverContent side={side} align={align} aria-label="Notifications" className="w-[min(340px,calc(100vw-24px))]">
          <div className="flex h-8 items-center justify-between gap-3 px-2">
            <p className="text-[13px] font-semibold">{showDone ? "Done" : "Notifications"}</p>
            {showDone || done.length > 0 ? <button type="button" onClick={() => setShowDone(!showDone)} className="rounded-[4px] text-[12px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring">{showDone ? "Back" : "Show done"}</button> : null}
          </div>
          {showDone ? (
            <ul className="max-h-[min(420px,60dvh)] overflow-y-auto">{done.map((entry) => row(entry, Check))}</ul>
          ) : count > 0 ? (
            <ul className="max-h-[min(420px,60dvh)] overflow-y-auto">
              {attention.map(({ kind, message, href }) => (
                <li key={kind}>
                  <PopoverClose asChild>
                    <Link href={href} className={ROW}>
                      <CircleAlert aria-hidden className={cn(LEAD, "text-caution")} strokeWidth={1.75} />
                      <span className="min-w-0 flex-1">{message}</span>
                    </Link>
                  </PopoverClose>
                </li>
              ))}
              {found.map((entry) => row(entry, Bot))}
            </ul>
          ) : (
            <p className="px-2 pb-3 pt-1 text-[13px] text-muted-foreground">{notices ? "Nothing needs you right now." : failed ? "Notifications couldn’t be read. Try again in a minute." : "Looking…"}</p>
          )}
        </PopoverContent>
      </Popover>

      <Sheet open={reading} onOpenChange={setReading} title={finding?.title ?? ""}>
        {finding ? (
          <>
            <p className="-mt-3 text-caption text-muted-foreground">{finding.agent}, <Ago at={finding.created_at} /></p>
            <p className="mt-4 max-h-[45dvh] overflow-y-auto whitespace-pre-line break-words text-body">{finding.detail}</p>
            {error ? <p role="alert" className="mt-3 text-caption text-destructive">{error}</p> : null}
            {finding.closed_at ? (
              <p className="mt-6 text-caption text-muted-foreground">Marked as done {finding.closed_by ? `by ${finding.closed_by}, ` : ""}<Ago at={finding.closed_at} /></p>
            ) : mayClose ? (
              <div className="mt-6 flex justify-end"><Button variant="primary" disabled={busy} onClick={() => void markDone(finding.id)}>{busy ? "Marking…" : "Mark as done"}</Button></div>
            ) : null}
          </>
        ) : null}
      </Sheet>
    </>
  );
}
