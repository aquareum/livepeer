import { DiscordMark, SlackMark, TeamsMark } from "@livepeer/ui";
import { Webhook } from "lucide-react";

import type { WebhookService } from "../views/alert-settings";

const MARKS = { slack: SlackMark, discord: DiscordMark, teams: TeamsMark, other: Webhook } as const;

/** The mark of the service alerts go to, or a plain hook for any other address. */
export function ServiceMark({ service, className }: { service: WebhookService | null; className?: string }) {
  const Mark = MARKS[service ?? "other"];
  return <Mark aria-hidden className={className} />;
}
