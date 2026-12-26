"use client";

import type { AgentFinding } from "@livepeer/api-client";
import { Popover, PopoverContent, PopoverTrigger } from "@livepeer/ui";
import { Bell, CircleCheck, Settings2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";

import { AlertRow, FindingSheet, useAnswer, type ConsoleAlert, type FindingAnswers } from "../components/alert-row";
import type { ConsoleLinkProps } from "./console-shell";
import { useOperatorCan } from "./role";

export interface NoticesProps {
  /** Everything open now, in the order it is shown. */
  read: () => Promise<ConsoleAlert[]>;
  answers: FindingAnswers;
}

interface Notices {
  /** Null until they have been read once. */
  alerts: ConsoleAlert[] | null;
  /** The last try didn't go through. What was read before stays. */
  failed: boolean;
  reload: () => Promise<void>;
  answers: FindingAnswers;
}

/** How often the bell is brought up to date while the console is on screen. */
const EVERY_MS = 60_000;
/** The most a menu shows. The page has the rest. */
const SHOWN = 5;

const NoticesContext = createContext<Notices | null>(null);

/** Brings the bell up to date, for a page that has just changed what is open. */
export function useReloadNotices(): () => Promise<void> {
  const notices = useContext(NoticesContext);
  return useCallback(async () => notices?.reload(), [notices]);
}

/** Reads what is open as the console opens, every minute it is on screen, and when it is looked at again. With no `notices` there is no bell. */
export function NoticesProvider({ notices, children }: { notices: NoticesProps | null; children: ReactNode }) {
  const [alerts, setAlerts] = useState<ConsoleAlert[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const read = notices?.read;
  const answers = notices?.answers;
  const reload = useCallback(async () => {
    if (!read) return;
    const asked = ++latest.current;
    const answer = await read().catch(() => null);
    if (asked !== latest.current) return;
    setFailed(answer === null);
    if (answer) setAlerts(answer);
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
  const value = useMemo(() => (answers ? { alerts, failed, reload, answers } : null), [alerts, failed, reload, answers]);
  return <NoticesContext.Provider value={value}>{children}</NoticesContext.Provider>;
}

/** The bell, on every page of the console, with how many things need someone. */
export function NoticesBell({ Link, side, align }: { Link: ComponentType<ConsoleLinkProps>; side: "top" | "bottom"; align: "start" | "end" }) {
  const notices = useContext(NoticesContext);
  return notices ? <BellMenu {...notices} Link={Link} side={side} align={align} /> : null;
}

function BellMenu({ alerts, failed, reload, answers, Link, side, align }: Notices & { Link: ComponentType<ConsoleLinkProps>; side: "top" | "bottom"; align: "start" | "end" }) {
  const mayClose = useOperatorCan()("close_finding");
  const [open, setOpen] = useState(false);
  const [finding, setFinding] = useState<AgentFinding | null>(null);
  const [reading, setReading] = useState(false);
  const answer = useAnswer(answers, reload);
  const count = alerts?.length ?? 0;
  const shut = () => setOpen(false);

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          answer.clear();
          if (next) void reload();
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={count === 0 ? "Alerts" : `Alerts, ${count} open`}
            title="Alerts"
            className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-[background-color,color,transform] duration-200 hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.96] data-[state=open]:bg-hover data-[state=open]:text-foreground"
          >
            <Bell aria-hidden className="size-4" strokeWidth={1.75} />
            {count > 0 ? <span aria-hidden className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-semibold leading-none tabular-nums text-background">{count > 9 ? "9+" : count}</span> : null}
          </button>
        </PopoverTrigger>
        <PopoverContent side={side} align={align} aria-label="Alerts" className="w-[min(380px,calc(100vw-24px))] overflow-hidden p-0">
          <div className="flex h-12 items-center justify-between border-b border-hairline pl-4 pr-2">
            <p className="text-body font-semibold">Alerts{count > 0 ? <span className="ml-2 text-[12px] font-normal text-subtle-foreground">{count} open</span> : null}</p>
            <Link href="/console/alerts/settings" aria-label="Alert settings" title="Alert settings" onClick={shut} className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors duration-150 hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring">
              <Settings2 aria-hidden className="size-4" strokeWidth={1.75} />
            </Link>
          </div>
          {alerts && count > 0 ? (
            <ul className="max-h-[min(400px,55dvh)] divide-y divide-hairline overflow-y-auto">
              {alerts.slice(0, SHOWN).map((alert) => (
                <AlertRow
                  key={alert.id}
                  alert={alert}
                  Link={Link}
                  className="px-4 py-3"
                  onFollow={shut}
                  busy={answer.busy !== null}
                  onDone={mayClose ? (id) => void answer.answer("close", id) : undefined}
                  onOpen={(next) => {
                    setFinding(next);
                    shut();
                    setReading(true);
                  }}
                />
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center px-6 py-9 text-center">
              {alerts ? <CircleCheck aria-hidden className="mb-2 size-5 text-subtle-foreground" strokeWidth={1.5} /> : null}
              <p className="text-[13px] text-muted-foreground">{alerts ? "No open alerts. Nothing needs fixing." : failed ? "Alerts couldn’t be read. Try again in a minute." : "Looking…"}</p>
            </div>
          )}
          {answer.error ? <p role="alert" className="border-t border-hairline px-4 py-2 text-[12px] text-destructive">{answer.error}</p> : null}
          <Link href="/console/alerts" onClick={shut} className="flex h-10 items-center justify-center border-t border-hairline text-[13px] font-medium text-muted-foreground outline-none transition-colors duration-150 hover:bg-hover hover:text-foreground focus-visible:bg-hover">
            {count > SHOWN ? `See all ${count} alerts` : "See all alerts"}
          </Link>
        </PopoverContent>
      </Popover>
      <FindingSheet finding={finding} open={reading} onOpenChange={setReading} answers={answer} />
    </>
  );
}
