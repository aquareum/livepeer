"use client";

import { Button, Sheet } from "@livepeer/ui";
import { Check, CircleAlert, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { useChat } from "../chat/chat-state";
import { ConfirmInPlace, SetUpPasskey, type Confirming, type SettingUp } from "./confirm-in-place";

/** What a change answered with that is shown once and kept nowhere. A `path` is shown as a link on this instance. */
export interface ChangeShown {
  title: string;
  description: string;
  value: string;
  kind: "secret" | "path";
}

/** How a change that was paused for a confirmation ended. */
export type ChangeOutcome = { ok: true; message: string; shown?: ChangeShown } | { ok: false; message: string };

/**
 * A change this browser's operator asked for when their sign-in was too old for it. `waiting` for them to confirm
 * it is them in a dialog here, when they have a passkey for it. `confirmed` once they have signed in again: it is carried out as the page opens, or asked about once more when `again` is set.
 * `cancelled` and `late` are the two ways it ends with nothing changed.
 */
export type PendingChange =
  | { state: "waiting"; asked: number; elsewhere: string; doing: string; again: { title: string; body: string; confirm: string } | null }
  | { state: "confirmed"; doing: string; again: { title: string; body: string; confirm: string } | null }
  | { state: "cancelled" | "late" };

const NOT_MADE: Record<"cancelled" | "late", string> = {
  cancelled: "You didn't confirm it was you, so nothing was changed.",
  late: "That took more than five minutes, so nothing was changed. Do it again and it will go through.",
};

/** `settling` is the moment after the change is made and before the page's own data, read again, has arrived. */
type Phase = { kind: "idle" } | { kind: "asking" } | { kind: "running" } | { kind: "settling"; outcome: ChangeOutcome | null } | { kind: "said"; outcome: ChangeOutcome };

/**
 * Wraps every console page, and is where a change paused for a confirmation is finished. The console says
 * nothing about how old a sign-in is while its operator reads. When they change something and the sign-in is
 * too old, the server keeps the change and asks them to confirm it is them: in a dialog over the page, or at the
 * sign-in page when they have no passkey here. This then carries the change out before the page is drawn, so the
 * page opens showing it. `finish` carries it out, once; `drop` forgets it. Back from the sign-in page, they are
 * offered a passkey for next time (`docs/confirm-in-place.md`).
 */
export function PausedChange({ pending, finish, drop, confirming, setUp, children }: { pending: PendingChange | null; finish: () => Promise<ChangeOutcome | null>; drop: () => Promise<void>; confirming: Confirming; setUp: SettingUp; children: ReactNode }) {
  // What the page opened with: a return from the sign-in page. One that waits here can come at any time after.
  const [first] = useState(() => (pending?.state === "waiting" ? null : pending));
  const waiting = pending?.state === "waiting" ? pending : null;
  // The page under the dialog starts afresh, so the form the change was pressed in isn't left open and busy.
  const [asked, setAsked] = useState(waiting?.asked ?? 0);
  if (waiting && waiting.asked !== asked) setAsked(waiting.asked);
  const [declined, setDeclined] = useState(0);
  const [doing, setDoing] = useState(first?.state === "confirmed" ? first.doing : "");
  const [phase, setPhase] = useState<Phase>(() =>
    first === null ? { kind: "idle" } : first.state === "confirmed" ? { kind: first.again ? "asking" : "running" } : { kind: "said", outcome: { ok: false, message: NOT_MADE[first.state] } },
  );
  /** Whether the change the page opened with was made, which is when a passkey is offered for the next. */
  const [made, setMade] = useState(false);
  const [shown, setShown] = useState<ChangeShown | null>(null);
  const [copied, setCopied] = useState(false);
  const begun = useRef(false);
  const reread = useChat()?.reread;
  const chat = useRef(reread);
  chat.current = reread;

  const run = useCallback(async () => {
    setPhase({ kind: "running" });
    const outcome = await finish().catch((): ChangeOutcome => ({ ok: false, message: "That didn't go through. Look at the page before trying again." }));
    // Null when it was already carried out, in another tab say. The page then simply opens.
    setPhase({ kind: "settling", outcome });
  }, [finish]);

  // The page is drawn only once the server has read it again, which is when it stops naming a change to
  // finish. Drawn sooner, a list would open as it was before the change. It isn't waited for long.
  const settled = phase.kind === "settling" && pending === null;
  useEffect(() => {
    if (phase.kind !== "settling") return;
    const show = () => {
      // It may be one the chat offered, which then says that it was made.
      chat.current?.();
      setPhase(phase.outcome ? { kind: "said", outcome: phase.outcome } : { kind: "idle" });
      if (phase.outcome?.ok) setMade(true);
      if (phase.outcome?.ok && phase.outcome.shown) setShown(phase.outcome.shown);
    };
    if (settled) return show();
    const timer = window.setTimeout(show, 4000);
    return () => window.clearTimeout(timer);
  }, [phase, settled]);

  useEffect(() => {
    if (begun.current || first === null) return;
    begun.current = true;
    if (first.state !== "confirmed") void drop().catch(() => undefined);
    else if (!first.again) void run();
  }, [first, drop, run]);

  // Back from the provider's page without confirming restores this one as it was left, mid-change. Read it again.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  const outcome = phase.kind === "said" ? phase.outcome : null;
  useEffect(() => {
    if (!outcome?.ok) return;
    const timer = window.setTimeout(() => setPhase({ kind: "idle" }), 6000);
    return () => window.clearTimeout(timer);
  }, [outcome]);

  const again = first?.state === "confirmed" ? first.again : null;
  const decline = () => {
    setPhase({ kind: "idle" });
    chat.current?.();
    void drop().catch(() => undefined);
  };
  const value = shown ? (shown.kind === "path" ? `${window.location.origin}${shown.value}` : shown.value) : "";

  if (phase.kind === "running" || phase.kind === "settling") {
    return (
      <div role="status" className="flex min-h-[50dvh] flex-1 items-center justify-center px-6 text-body text-muted-foreground">
        {doing}…
      </div>
    );
  }
  return (
    <>
      <Fragment key={asked}>{children}</Fragment>
      {waiting && waiting.asked !== declined ? (
        <ConfirmInPlace
          key={`confirm-${waiting.asked}`}
          change={waiting}
          {...confirming}
          confirmed={() => {
            setDoing(waiting.doing);
            void run();
          }}
          decline={() => {
            setDeclined(waiting.asked);
            setPhase({ kind: "said", outcome: { ok: false, message: NOT_MADE.cancelled } });
            chat.current?.();
            void drop().catch(() => undefined);
          }}
        />
      ) : null}
      {first?.state === "confirmed" ? <SetUpPasskey ready={shown === null && phase.kind !== "asking" && made} {...setUp} done={(message) => setPhase({ kind: "said", outcome: { ok: true, message } })} /> : null}
      {again ? (
        <Sheet open={phase.kind === "asking"} onOpenChange={(open) => !open && phase.kind === "asking" && decline()} title={again.title} description={`You've confirmed it's you. ${again.body}`}>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={decline}>Not now</Button>
            <Button variant="destructive" className="flex-1" onClick={() => void run()}>{again.confirm}</Button>
          </div>
        </Sheet>
      ) : null}
      <Sheet open={shown !== null} onOpenChange={(open) => !open && setShown(null)} title={shown?.title ?? ""} description={shown?.description}>
        <div className="flex flex-col gap-3">
          <p className="break-all rounded-field bg-muted px-3 py-2.5 font-mono text-[12px]">{value}</p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => void navigator.clipboard.writeText(value).then(() => setCopied(true), () => undefined)}>{copied ? "Copied" : "Copy"}</Button>
            <Button variant="primary" className="flex-1" onClick={() => setShown(null)}>Done</Button>
          </div>
        </div>
      </Sheet>
      {outcome && shown === null ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[max(var(--menu-room,0px),calc(env(safe-area-inset-bottom)+16px))] z-40 flex justify-center px-4">
          <div role={outcome.ok ? "status" : "alert"} className="pointer-events-auto flex max-w-[480px] items-start gap-2.5 rounded-card border border-hairline bg-popover py-2.5 pl-3.5 pr-2 text-[13px] text-popover-foreground shadow-float animate-[pop-in_240ms_var(--ease-out-expo)]">
            {outcome.ok ? <Check className="mt-0.5 size-4 shrink-0 text-brand" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />}
            <p className="min-w-0 py-px">{outcome.message}</p>
            <button type="button" aria-label="Close" onClick={() => setPhase({ kind: "idle" })} className="-my-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-hover hover:text-foreground">
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
