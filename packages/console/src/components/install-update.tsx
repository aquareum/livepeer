"use client";

import type { UpdateProgress } from "@livepeer/api-client";
import { Button, Sheet, StatusPill, isLeaving } from "@livepeer/ui";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { useOperatorCan } from "../shell/role";

export interface UpdateActions {
  /** How many videos and pictures are being made, asked as Update is pressed. */
  making: () => Promise<number>;
  install: (version: string, wait: boolean) => Promise<{ ok: true; progress: UpdateProgress } | { ok: false; error: string }>;
  cancel: () => Promise<{ ok: true; progress: UpdateProgress } | { ok: false; error: string }>;
}

const Actions = createContext<UpdateActions | null>(null);
/** Gives the console's pages and its chat the way to install an update. */
export const UpdateActionsProvider = ({ actions, children }: { actions: UpdateActions; children: ReactNode }) => <Actions.Provider value={actions}>{children}</Actions.Provider>;

/** The states nothing follows. */
export const ENDED: ReadonlyArray<UpdateProgress["state"]> = ["done", "went_back", "failed", "cancelled"];
const LOOK_MS = 2000;
/** Longer than a new version takes to come up, or the old one to come back. */
const AWAY_LONG_MS = 10 * 60_000;

/** What each step means for whoever is waiting. */
export function updateWords({ state, version, making, videos_carry_on, why }: UpdateProgress): { pill: string; tone: "waiting" | "stopped" | "done"; says: string } {
  switch (state) {
    case "asked":
    case "building":
      return { pill: `Getting ${version} ready`, tone: "waiting", says: "Everything keeps working. This takes a few minutes, and you can leave this page." };
    case "waiting":
      if (videos_carry_on) return { pill: making > 0 ? "Waiting for the last answers" : "Almost ready", tone: "waiting", says: "Videos being made carry on through the update. New ones start by themselves once it’s in." };
      return making > 0
        ? { pill: making === 1 ? "Waiting for 1 job to finish" : `Waiting for ${making} jobs to finish`, tone: "waiting", says: "New ones wait in line and start by themselves once it’s in, so nobody loses anything. This can take up to 15 minutes." }
        : { pill: "Checking nothing is being made", tone: "waiting", says: "New ones wait in line and start by themselves once it’s in." };
    case "installing":
      return { pill: `Installing ${version}`, tone: "waiting", says: `The console and Studio are away for a minute or two. ${videos_carry_on ? "Videos being made carry on, and this" : "This"} page comes back by itself.` };
    case "done":
      return { pill: `Updated to ${version}`, tone: "done", says: "Everything is running." };
    case "went_back":
      return { pill: "The old version is back", tone: "stopped", says: `${version} didn’t work here, so everything was put back as it was.${why ? ` What went wrong: ${why}.` : ""}` };
    case "failed":
      return { pill: "The update didn’t go in", tone: "stopped", says: why ? `${why}${/[.!?]$/.test(why) ? "" : "."}` : "Nothing was changed." };
    case "cancelled":
      return { pill: "Cancelled", tone: "stopped", says: "Nothing was changed." };
  }
}

export interface Updating {
  progress: UpdateProgress | null;
  busy: boolean;
  error: string | null;
  /** Installs it, or asks first when something is being made. */
  start: (version: string) => void;
  question: { making: number; answer: (wait: boolean) => void; close: () => void } | null;
  cancel: (() => void) | null;
}

/** Follows an update from the press to the end, through the minute in which the console itself is away. */
export function useUpdating(initial: UpdateProgress | null): Updating {
  const actions = useContext(Actions);
  const can = useOperatorCan();
  const [progress, setProgress] = useState(initial);
  // The page was read again, as after someone confirmed it was them and the change was made without this.
  const [read, setRead] = useState(initial);
  if (initial?.at !== read?.at) {
    setRead(initial);
    setProgress(initial);
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState<{ version: string; making: number } | null>(null);
  const away = useRef<number | null>(null);
  const going = progress !== null && !ENDED.includes(progress.state);

  const look = useCallback(async () => {
    // The page's own server action has a new address once a new version is in, so the end is looked for with a plain request.
    const answer = await fetch("/api/updates/progress", { cache: "no-store" }).then((response) => (response.ok ? (response.json() as Promise<{ install: UpdateProgress | null }>) : null), () => null);
    if (!answer) {
      away.current ??= Date.now();
      // It went before it could say so.
      setProgress((last) => (last?.state === "waiting" && last.making === 0 ? { ...last, state: "installing" } : last));
      if (Date.now() - away.current > AWAY_LONG_MS) setError("The console hasn’t come back yet. On the server, run ./livepeer doctor to see why.");
      return;
    }
    away.current = null;
    setError(null);
    if (answer.install) setProgress(answer.install);
  }, []);

  useEffect(() => {
    if (!going) return;
    const timer = setInterval(() => void look(), LOOK_MS);
    return () => clearInterval(timer);
  }, [going, look]);

  const run = async (doing: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await doing();
    } catch (cause) {
      if (!isLeaving(cause)) setError("That didn’t go through. Try again.");
    }
    setBusy(false);
  };
  const install = async (version: string, wait: boolean) => {
    const answer = await actions?.install(version, wait);
    if (answer?.ok) setProgress(answer.progress);
    else setError(answer?.error ?? "Updates can’t be started from here.");
  };
  return {
    progress,
    busy,
    error,
    start: (version) => void run(async () => {
      // One that can't be counted is waited for.
      const making = (await actions?.making().catch(() => 0)) ?? 0;
      if (making > 0) setAsked({ version, making });
      else await install(version, true);
    }),
    question: asked && {
      making: asked.making,
      close: () => setAsked(null),
      answer: (wait) => {
        setAsked(null);
        void run(() => install(asked.version, wait));
      },
    },
    cancel: can("install_update") && progress && ["asked", "building", "waiting"].includes(progress.state)
      ? () => void run(async () => {
          const answer = await actions?.cancel();
          if (answer?.ok) setProgress(answer.progress);
          else setError(answer?.error ?? "Updates can’t be cancelled from here.");
        })
      : null,
  };
}

/** What to do about the videos being made, asked once, as Update is pressed. */
export function UpdateQuestion({ updating: { question } }: { updating: Updating }) {
  // Kept as it was while it closes.
  const [last, setLast] = useState(0);
  if (question && question.making !== last) setLast(question.making);
  const one = last === 1;
  return (
    <Sheet
      open={question !== null}
      onOpenChange={(open) => !open && question?.close()}
      title={one ? "1 video or picture is being made" : `${last} videos and pictures are being made`}
      description={`Most updates let ${one ? "it" : "them"} carry on. If this one can’t, it can wait up to 15 minutes, or stop ${one ? "it, and it is" : "them, and they are"} lost.`}
    >
      <div className="flex flex-col gap-2">
        <Button variant="primary" onClick={() => question?.answer(true)}>Update and keep {one ? "it" : "them"}</Button>
        <Button variant="destructive" onClick={() => question?.answer(false)}>Update now, even if {one ? "it stops" : "they stop"}</Button>
      </div>
    </Sheet>
  );
}

/** Where an update has got to, with the way to call it off while nothing has changed. */
export function UpdateStanding({ updating: { progress, busy, error, cancel } }: { updating: Updating }) {
  if (!progress) return error ? <p role="alert" className="text-[13px] text-destructive">{error}</p> : null;
  const { pill, tone, says } = updateWords(progress);
  return (
    <div>
      <div className="flex min-h-[34px] flex-wrap items-center justify-between gap-3">
        <StatusPill tone={tone}>{pill}</StatusPill>
        {cancel ? <Button size="sm" variant="ghost" disabled={busy} onClick={cancel}>Cancel</Button> : null}
      </div>
      <p className="mt-2 text-[13px] leading-[18px] text-muted-foreground [overflow-wrap:anywhere]">{says}</p>
      {error ? <p role="alert" className="mt-1 text-[13px] text-destructive">{error}</p> : null}
    </div>
  );
}
