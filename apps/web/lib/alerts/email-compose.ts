import { proposalInPublic } from "@livepeer/api-client";

import { ADMIN_PATHS, ALERT_SETTINGS_PATH } from "../admin-paths";
import type { EmailMessage } from "../email/types";
import type { PostedFinding } from "../public-api/operations";
import { alertNotification } from "./compose";
import type { Alert } from "./decide";

/** Where an instance's console is, for the links in an email. Null while the instance doesn't know its own address. */
export type ConsoleBase = string | null;

/** What an email or a webhook adds to a phone's sentence: what it means, and the page to open. Null for an alert only phones get. */
export function alertDetails(alert: Alert): { about: string; page: string; open: string } | null {
  switch (alert.kind) {
    case "engine_not_ready":
      return { about: alert.over ? "Jobs can run again." : "Jobs can't run until it is. System shows what to check.", page: ADMIN_PATHS.system, open: "Open System" };
    case "jobs_failing":
      return { about: "Jobs shows which ones failed and why.", page: ADMIN_PATHS.jobs, open: "Open Jobs" };
    case "jobs_waiting":
      return { about: "Jobs shows what is waiting and what is running.", page: ADMIN_PATHS.jobs, open: "Open Jobs" };
    case "funds_low":
      return {
        about: alert.over ? "There is enough to keep jobs running." : alert.out ? "Nothing runs until money is added. Funding shows how to add it." : "Jobs stop when the money runs out. Funding shows what is left and how to add more.",
        page: ADMIN_PATHS.funding,
        open: "Open Funding",
      };
    case "reports_waiting":
      return { about: "Someone has reported something that was made or shared here.", page: ADMIN_PATHS.reports, open: "Open Reports" };
    // Told to the phones that were already enrolled, and to nobody else.
    case "phone_added":
      return null;
  }
}

/**
 * Something an agent on the team found, as an email or a webhook says it. Its title is the one piece of an alert that
 * isn't written here, so it is always said to be the agent's, and what it wrote underneath stays in the console: it may
 * repeat words a stranger chose.
 */
export function findingDetails({ agent, by, title, proposal }: PostedFinding): { title: string; about: string; page: string; open: string } {
  // What it asks for is in our words and names nobody. Approving is done in the console, by someone signed in.
  if (proposal && by === "person") return { title: `${agent} wants to ${proposalInPublic(proposal)}`, about: `${agent} is on your team and asked for this in Chat. Nothing changes until someone approves it.`, page: ADMIN_PATHS.alerts, open: "Approve or decline" };
  if (proposal) return { title: `${agent} wants to ${proposalInPublic(proposal)}`, about: `${agent} is an agent on your team. It says: ${title.replace(/[.!?]+$/u, "")}. Nothing changes until someone approves it.`, page: ADMIN_PATHS.alerts, open: "Approve or decline" };
  return { title: `${agent} says: ${title}`, about: `${agent} is an agent on your team. Alerts has the rest of what it found, and what it would do.`, page: ADMIN_PATHS.alerts, open: "Open Alerts" };
}

const escape = (text: string): string => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** The same few lines as plain text and as a page. The instance's name, and what an agent found, are all in it that isn't written here. */
function message(name: string, base: ConsoleBase, { title, about, page, open, why }: { title: string; about: string; page: string; open: string; why: string }): EmailMessage {
  const link = base ? `${base}${page}` : null;
  const choose = base ? `${base}${ALERT_SETTINGS_PATH}` : null;
  return {
    subject: `${name}: ${title}`,
    text: [title, "", about, ...(link ? ["", `${open}: ${link}`] : []), "", "--", `${why} Choose what you're emailed in the console's alert settings${choose ? `: ${choose}` : "."}`, ""].join("\n"),
    html: [
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"></head>',
      '<body style="margin:0;padding:32px 20px;font:15px/1.5 -apple-system,BlinkMacSystemFont,\'Segoe UI\',Helvetica,Arial,sans-serif"><div style="max-width:480px">',
      `<p style="margin:0 0 20px;font-size:13px;opacity:.65">${escape(name)}</p>`,
      `<h1 style="margin:0 0 8px;font-size:20px;line-height:1.3;font-weight:600">${escape(title)}</h1>`,
      `<p style="margin:0 0 20px">${escape(about)}</p>`,
      link ? `<p style="margin:0 0 28px"><a href="${escape(link)}" style="display:inline-block;padding:9px 16px;border-radius:8px;background:#18181b;color:#ffffff;border:1px solid #52525b;text-decoration:none;font-weight:500">${escape(open)}</a></p>` : "",
      `<p style="margin:0;font-size:13px;opacity:.65">${escape(why)} Choose what you're emailed on the console's ${choose ? `<a href="${escape(choose)}" style="color:inherit">Alerts page</a>` : "Alerts page"}.</p>`,
      "</div></body></html>",
    ].join(""),
  };
}

const WHY = (name: string) => `You're on the team that runs ${name}.`;

/**
 * An alert as an email. It opens with the sentence a phone would show, so both say the same thing, and like
 * that sentence it holds no amount, no error and nobody's name. Null for an alert that isn't sent by email.
 */
export function alertEmail(name: string, base: ConsoleBase, alert: Alert): EmailMessage | null {
  const rest = alertDetails(alert);
  return rest && message(name, base, { title: alertNotification(name, alert).body, ...rest, why: WHY(name) });
}

/** Something an agent on the team found, as an email. */
export function findingEmail(name: string, base: ConsoleBase, finding: PostedFinding): EmailMessage {
  return message(name, base, { ...findingDetails(finding), why: WHY(name) });
}

/** What "Send a test" sends. */
export function testEmail(name: string, base: ConsoleBase): EmailMessage {
  return message(name, base, { title: "Alerts reach this address", about: "This is the test you asked for. Nothing needs doing.", page: ALERT_SETTINGS_PATH, open: "Open alert settings", why: WHY(name) });
}
