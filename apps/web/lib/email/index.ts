import "server-only";

import { schema, sql, type Database } from "@livepeer/db";

import { mockMode } from "../auth/session";
import { database } from "../data/database";
import { env } from "../env";
import { instance } from "../instance";
import { readSmtp } from "./settings";
import { smtpProblem, smtpSender } from "./smtp";
import type { EmailSender } from "./types";

/** Whether the instance can send email: ready, not set up (which is fine: it is optional), or set up wrongly. */
export type EmailSetup = { state: "ready" | "none" | "problem"; detail: string };

/** The outbox keeps this many emails, newest last. */
const OUTBOX_LIMIT = 50;

/** What the settings alone say, in words safe to show an operator. It asks the mail server nothing. */
export function emailSetup(): EmailSetup {
  if (mockMode()) return { state: "ready", detail: "recorded, not sent (mock-only mode)" };
  const smtp = readSmtp(env);
  if (!smtp) return { state: "none", detail: "no mail server" };
  return smtp.ok ? { state: "ready", detail: `through ${smtp.value.host}` } : { state: "problem", detail: smtp.problem };
}

/** The same, having asked the mail server whether it accepts the instance. */
export async function checkedEmailSetup(): Promise<EmailSetup> {
  const setup = emailSetup();
  const smtp = mockMode() ? null : readSmtp(env);
  const problem = setup.state === "ready" && smtp?.ok ? await smtpProblem(smtp.value) : null;
  return problem ? { state: "problem", detail: problem } : setup;
}

/** The sender for mock-only mode, tests and CI: it contacts nobody and writes down what it would have sent, less who to. */
export function recordingEmailSender(db: () => Database): EmailSender {
  const { emailOutbox } = schema;
  return {
    async send(_to, message) {
      await db().insert(emailOutbox).values({ at: new Date(), subject: message.subject, body: message.text });
      await db().delete(emailOutbox).where(sql`${emailOutbox.seq} <= (select ${emailOutbox.seq} from ${emailOutbox} order by ${emailOutbox.seq} desc offset ${OUTBOX_LIMIT} limit 1)`);
      return { sent: true };
    },
  };
}

let built: { key: string; sender: EmailSender } | null = null;

/** What sends the instance's email, or null while it can't. One per process, rebuilt when its settings change. */
export function emailSender(): EmailSender | null {
  const smtp = mockMode() ? null : readSmtp(env);
  if (!mockMode() && !smtp?.ok) return null;
  const key = JSON.stringify(smtp);
  if (built?.key !== key) built = { key, sender: smtp?.ok ? smtpSender(smtp.value, async () => (await instance()).name) : recordingEmailSender(database) };
  return built.sender;
}
