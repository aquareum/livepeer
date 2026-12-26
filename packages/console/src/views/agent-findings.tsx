"use client";

import type { AgentFinding } from "@livepeer/api-client";
import { Button } from "@livepeer/ui";
import { useState } from "react";

import { Panel } from "../components/parts";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";

export interface AgentFindingsProps {
  /** Open ones, newest first. */
  findings: ReadonlyArray<AgentFinding>;
  close: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

/** Shown before "Show more": more than this would push the page's figures off the screen. */
const FIRST = 3;

/**
 * What the agents on the team found. The words are the agent's own and may repeat a stranger's, so they are plain text
 * under its name: nothing in them is a link.
 */
export function AgentFindings({ findings, close }: AgentFindingsProps) {
  const mayClose = useOperatorCan()("close_finding");
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const open = findings.filter(({ id }) => !closed.has(id));
  if (open.length === 0) return null;
  const shown = all ? open : open.slice(0, FIRST);

  const dismiss = async (id: string) => {
    setBusy(id);
    setError(null);
    const result = await close(id).catch(() => ({ ok: false as const, error: "That didn’t go through. Try again." }));
    setBusy(null);
    if (result.ok) setClosed((before) => new Set(before).add(id));
    else setError(result.error);
  };

  return (
    <Panel title={`Found by your agents (${open.length})`}>
      <ul className="divide-y divide-hairline rounded-card border border-hairline bg-card">
        {shown.map(({ id, agent, title, detail, created_at }) => (
          <li key={id} className="flex items-start gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="break-words text-[13px] font-medium">{title}</p>
              <p className="text-[12px] text-muted-foreground">{agent}, <When at={created_at} /></p>
              <details className="mt-1 text-[13px]">
                <summary className="w-fit cursor-pointer rounded-[4px] text-[12px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring">Details<span className="sr-only"> of {title}</span></summary>
                <p className="mt-1 max-w-[72ch] whitespace-pre-line break-words">{detail}</p>
              </details>
            </div>
            {mayClose ? <Button size="sm" variant="ghost" className="shrink-0" disabled={busy !== null} aria-label={`Close: ${title}`} onClick={() => void dismiss(id)}>{busy === id ? "Closing…" : "Close"}</Button> : null}
          </li>
        ))}
      </ul>
      {open.length > shown.length ? <Button size="sm" variant="ghost" className="mt-1" onClick={() => setAll(true)}>Show {open.length - shown.length} more</Button> : null}
      {error ? <p role="alert" className="mt-2 text-[12px] text-destructive">{error}</p> : null}
    </Panel>
  );
}
