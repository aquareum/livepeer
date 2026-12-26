import "server-only";

import type { TeamAlertKind } from "@livepeer/api-client";
import type { OwnEmail, TeamDestination } from "@livepeer/console";

import { alertEmails, alertWebhooks } from "../alerts";
import { TEAM_ALERT_CHOICES } from "../public-api/operations";
import { alertDestinations } from "../webhook";

/** The kinds in what a browser sent, whatever it sent. */
export const kindsOf = (sent: unknown): TeamAlertKind[] => TEAM_ALERT_CHOICES.map((choice) => choice.kind).filter((kind) => Array.isArray(sent) && sent.includes(kind));

/** One person's alerts by email, as the Alerts page shows them. */
export async function ownEmail(userId: string): Promise<OwnEmail> {
  const { address, kinds, last } = await alertEmails().own(userId);
  return { address, choices: TEAM_ALERT_CHOICES.map((choice) => ({ ...choice, on: kinds.includes(choice.kind) })), last };
}

/** Each place the whole team's alerts go, what it is told of, and how the last call went. */
export async function teamDestinations(): Promise<TeamDestination[]> {
  const webhooks = alertWebhooks();
  return Promise.all((await alertDestinations()).map(async (destination) => {
    const { kinds, last } = await webhooks.view(destination.id);
    return { ...destination, choices: TEAM_ALERT_CHOICES.map((choice) => ({ ...choice, on: kinds.includes(choice.kind) })), last };
  }));
}
