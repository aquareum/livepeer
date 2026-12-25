import "server-only";

import nodemailer from "nodemailer";
import type { SentMessageInfo, Transporter } from "nodemailer";

import { withRetries } from "../push/retry";
import type { SmtpSettings } from "./settings";
import type { EmailResult, EmailSender } from "./types";

/** How long to wait for the mail server to connect, greet and answer. */
const CONNECT_MS = 5_000;
const ANSWER_MS = 8_000;
/** The port where the connection is encrypted from its first byte. On any other it begins plain and is then switched. */
const TLS_PORT = 465;

function transport({ host, port, signIn }: SmtpSettings): Transporter<SentMessageInfo> {
  return nodemailer.createTransport({
    host,
    port,
    secure: port === TLS_PORT,
    // A password is never sent in the clear: a server that won't encrypt is refused.
    requireTLS: signIn !== null,
    ...(signIn ? { auth: { user: signIn.user, pass: signIn.password } } : {}),
    connectionTimeout: CONNECT_MS,
    greetingTimeout: CONNECT_MS,
    socketTimeout: ANSWER_MS,
    // A message is only ever the words given to it: never a file or a page read from an address in it.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

/** Why the mail server didn't take something, in our own words, and whether another try could go better. */
export function reasonOf(error: unknown): { problem: string; again: boolean } {
  const { code, responseCode, command, message } = (typeof error === "object" && error !== null ? error : {}) as { code?: unknown; responseCode?: unknown; command?: unknown; message?: unknown };
  // 4xx is "not now" and 5xx is "no", whichever step it answered.
  const later = typeof responseCode === "number" && responseCode < 500;
  if (code === "EAUTH") return { problem: "the mail server refused SMTP_USERNAME and SMTP_PASSWORD", again: later };
  if (code === "ETLS") return { problem: "the mail server didn't offer an encrypted connection", again: false };
  if (typeof responseCode === "number") {
    if (later) return { problem: "the mail server was too busy", again: true };
    if (command === "MAIL FROM") return { problem: "the mail server refused to send from EMAIL_FROM", again: false };
    if (command === "RCPT TO") return { problem: "the mail server refused the address", again: false };
    return { problem: "the mail server refused the message", again: false };
  }
  // Only the message tells a certificate that isn't trusted from a server that isn't there.
  if (code === "ESOCKET" && /certificate|altnames/i.test(String(message))) return { problem: "the mail server's certificate isn't trusted, or is for another name", again: false };
  return { problem: "the mail server couldn't be reached", again: true };
}

/** Sends through the instance's mail server, trying again when it is busy or can't be reached. */
export function smtpSender(settings: SmtpSettings, name: () => Promise<string>, wait?: (ms: number) => Promise<void>): EmailSender {
  const mail = transport(settings);
  return {
    async send(to, message): Promise<EmailResult> {
      const from = { name: await name(), address: settings.from };
      // The same id each time it is tried, so a server that took it and didn't say so can tell it is one message.
      const messageId = `<${crypto.randomUUID()}@${settings.from.split("@")[1]}>`;
      const result = await withRetries(async () => {
        try {
          await mail.sendMail({ from, to: { name: "", address: to }, subject: message.subject, text: message.text, html: message.html, messageId, headers: { "Auto-Submitted": "auto-generated" } });
          return { outcome: "sent", detail: null };
        } catch (error) {
          const { problem, again } = reasonOf(error);
          return { outcome: again ? "again" : "failed", detail: problem };
        }
      }, wait);
      return result.outcome === "sent" ? { sent: true } : { sent: false, problem: result.detail ?? "the mail server couldn't be reached" };
    },
  };
}

/** Whether the mail server answers and accepts the instance's sign-in, without sending anything. Null when it does. */
export async function smtpProblem(settings: SmtpSettings): Promise<string | null> {
  try {
    await transport(settings).verify();
    return null;
  } catch (error) {
    return reasonOf(error).problem;
  }
}
