"use client";

import type { AgentFinding } from "@livepeer/api-client";
import { Button, Sheet } from "@livepeer/ui";
import { Bot, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { Ago } from "../components/when";
import { useOperatorCan } from "../shell/role";

export interface AgentFindingsProps {
  /** Open ones, newest first. */
  findings: ReadonlyArray<AgentFinding>;
  close: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

/**
 * What the agents on the team found: one line on Home however many there are, which opens them one at a time. The words
 * are the agent's own and may repeat a stranger's, so they are plain text under its name: nothing in them is a link.
 */
export function AgentFindings({ findings, close }: AgentFindingsProps) {
  const mayClose = useOperatorCan()("close_finding");
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const left = findings.filter(({ id }) => !done.has(id));
  const [newest] = left;
  // The last one marked done leaves the place it was in past the end.
  const place = Math.min(at, left.length - 1);
  const shown = left[place];
  if (!newest || !shown) return null;

  const turnTo = (next: number) => {
    setAt(next);
    setError(null);
  };
  const markDone = async (id: string) => {
    setBusy(true);
    setError(null);
    const result = await close(id).catch(() => ({ ok: false as const, error: "That didn’t go through. Try again." }));
    setBusy(false);
    if (result.ok) setDone((before) => new Set(before).add(id));
    else setError(result.error);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          turnTo(0);
          setOpen(true);
        }}
        className="mb-3 flex h-11 w-full items-center gap-3 rounded-card border border-hairline bg-card px-4 text-left text-[13px] outline-none transition-colors hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Bot aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate"><span className="sr-only">Found by {newest.agent}: </span>{newest.title}</span>
        {left.length > 1 ? <span className="shrink-0 text-muted-foreground">+{left.length - 1}<span className="sr-only"> more</span></span> : null}
        <span className="ml-auto shrink-0 text-[12px] text-subtle-foreground max-sm:hidden"><Ago at={newest.created_at} /></span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-subtle-foreground max-sm:ml-auto" />
      </button>

      <Sheet open={open} onOpenChange={setOpen} title={shown.title}>
        <p className="-mt-3 text-caption text-muted-foreground">{shown.agent}, <Ago at={shown.created_at} /></p>
        <p className="mt-4 max-h-[45dvh] overflow-y-auto whitespace-pre-line break-words text-body">{shown.detail}</p>
        {error ? <p role="alert" className="mt-3 text-caption text-destructive">{error}</p> : null}
        {left.length > 1 || mayClose ? (
          <div className="mt-6 flex min-h-9 items-center justify-between gap-3">
            {left.length > 1 ? (
              <div className="-ml-2 flex items-center gap-1 text-caption text-muted-foreground">
                <Button size="sm" variant="ghost" aria-label="Newer" disabled={busy || place === 0} onClick={() => turnTo(place - 1)}><ChevronLeft /></Button>
                <span aria-live="polite" className="tabular-nums">{place + 1} of {left.length}</span>
                <Button size="sm" variant="ghost" aria-label="Older" disabled={busy || place === left.length - 1} onClick={() => turnTo(place + 1)}><ChevronRight /></Button>
              </div>
            ) : <span />}
            {mayClose ? <Button variant="primary" disabled={busy} onClick={() => void markDone(shown.id)}>{busy ? "Marking…" : "Mark as done"}</Button> : null}
          </div>
        ) : null}
      </Sheet>
    </>
  );
}
