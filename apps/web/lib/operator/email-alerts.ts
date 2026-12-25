import "server-only";

import type { OperatorAlertKind } from "@livepeer/api-client";
import type { OwnEmail } from "@livepeer/console";

import { alertEmails } from "../alerts";
import { ALERT_CHOICES } from "../public-api/operations";

/** The kinds in what a browser sent, whatever it sent. */
export const kindsOf = (sent: unknown): OperatorAlertKind[] => ALERT_CHOICES.map((choice) => choice.kind).filter((kind) => Array.isArray(sent) && sent.includes(kind));

/** One person's alerts by email, as the Alerts page shows them. */
export async function ownEmail(userId: string): Promise<OwnEmail> {
  const { address, kinds, last } = await alertEmails().own(userId);
  return { address, choices: ALERT_CHOICES.map((choice) => ({ ...choice, on: kinds.includes(choice.kind) })), last };
}
