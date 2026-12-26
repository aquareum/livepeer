"use client";

import type { ReportReason } from "@livepeer/api-client/types";
import { Button, cn, Textarea } from "@livepeer/ui";
import { useState } from "react";

import { REPORT_NOTE_LIMIT, REPORT_REASONS } from "./report-reasons";

/** What came of sending a report: nothing more to say, or why the instance wouldn't take it, in words for the person. */
export type ReportOutcome = { refused: string } | null;

export interface ReportFormProps {
  /** What the choice of reasons is called for a screen reader. */
  question: string;
  /** Said once it has been sent. */
  thanks: string;
  report: (reason: ReportReason, note: string | null) => Promise<ReportOutcome>;
  onDone: () => void;
}

/** Why someone is reporting something, and anything they want to add: the same for a character and for a result. */
export function ReportForm({ question, thanks, report, onDone }: ReportFormProps) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"writing" | "sending" | "sent">("writing");
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!reason) return;
    setState("sending");
    setError(null);
    try {
      const outcome = await report(reason, note.trim() || null);
      if (outcome) setError(outcome.refused);
      setState(outcome ? "writing" : "sent");
    } catch {
      setError("That didn't send. Check your connection and try again.");
      setState("writing");
    }
  };

  if (state === "sent") {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-body text-foreground">{thanks}</p>
        <Button variant="primary" onClick={onDone}>Done</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label={question} className="flex flex-col divide-y divide-hairline">
        {REPORT_REASONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={reason === option.value}
            onClick={() => setReason(option.value)}
            className="flex h-11 items-center justify-between text-left text-body text-foreground outline-none focus-visible:bg-hover"
          >
            {option.label}
            <span aria-hidden className={cn("size-4 rounded-full border transition-[border-width,border-color]", reason === option.value ? "border-[5px] border-foreground" : "border-input")} />
          </button>
        ))}
      </div>
      <Textarea rows={2} value={note} maxLength={REPORT_NOTE_LIMIT} onChange={(event) => setNote(event.target.value)} placeholder="Anything to add (optional)" aria-label="Anything to add" />
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
      <Button variant="primary" disabled={!reason || state === "sending"} onClick={send}>{state === "sending" ? "Sending…" : "Send report"}</Button>
    </div>
  );
}
