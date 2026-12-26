"use client";

import type { AgentFinding } from "@livepeer/api-client";
import { Button } from "@livepeer/ui";
import { Settings2 } from "lucide-react";
import { useState, type ComponentType } from "react";

import { AlertRow, FindingSheet, useAnswer, type ConsoleAlert, type FindingAnswers } from "../components/alert-row";
import { LinkSwitch } from "../components/link-switch";
import { ConsolePage } from "../components/parts";
import type { ConsoleLinkProps } from "../shell/console-shell";
import { useReloadNotices } from "../shell/notices";
import { useOperatorCan } from "../shell/role";

export interface AlertsViewProps {
  alerts: ReadonlyArray<ConsoleAlert>;
  showing: "open" | "done";
  answers: FindingAnswers;
  Link: ComponentType<ConsoleLinkProps>;
}

/** Everything that needs someone on the team, and what did in the last 90 days. */
export function AlertsView({ alerts, showing, answers, Link }: AlertsViewProps) {
  const mayClose = useOperatorCan()("close_finding");
  const answer = useAnswer(answers, useReloadNotices());
  const [finding, setFinding] = useState<AgentFinding | null>(null);
  const [reading, setReading] = useState(false);
  return (
    <ConsolePage
      title="Alerts"
      description="What’s wrong with the service, and what your agents want to do about it."
      actions={<Button asChild size="sm"><Link href="/console/alerts/settings"><Settings2 aria-hidden />Settings</Link></Button>}
    >
      <div className="mb-3">
        <LinkSwitch name="Alerts shown" value={showing} options={[{ value: "open", label: "Open", href: "/console/alerts" }, { value: "done", label: "Done", href: "/console/alerts?show=done" }]} Link={Link} />
      </div>
      {answer.error && !reading ? <p role="alert" className="mb-3 text-[13px] text-destructive">{answer.error}</p> : null}
      {alerts.length === 0 ? (
        <div className="rounded-card border border-dashed border-input px-6 py-12 text-center text-[13px] text-muted-foreground">
          {showing === "open" ? "No open alerts. Nothing needs fixing." : "Nothing here yet. Alerts are kept for 90 days once they are over."}
        </div>
      ) : (
        <ul className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-card">
          {alerts.map((alert) => (
            <AlertRow
              key={alert.id}
              alert={alert}
              Link={Link}
              className="px-4 py-3"
              busy={answer.busy !== null}
              onDone={mayClose ? (id) => void answer.answer("close", id) : undefined}
              onOpen={(next) => {
                answer.clear();
                setFinding(next);
                setReading(true);
              }}
            />
          ))}
        </ul>
      )}
      <FindingSheet finding={finding} open={reading} onOpenChange={setReading} answers={answer} />
    </ConsolePage>
  );
}
