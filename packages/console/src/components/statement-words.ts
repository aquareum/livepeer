import { monthWindow, type Statement } from "@livepeer/api-client";

const inUtc = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });

/** "November 2026" */
export const monthName = (month: string): string => inUtc({ month: "long", year: "numeric" }).format(monthWindow(month)?.start ?? 0);

/** "November 4" */
export const dayName = (at: string): string => inUtc({ month: "long", day: "numeric" }).format(new Date(at));

/** The last day of the month, or today for one still under way. */
export const lastDay = ({ ends_at: end, open }: Pick<Statement, "ends_at" | "open">, now = new Date()): string => new Date(open && Date.parse(end) > now.getTime() ? now : Date.parse(end) - 1).toISOString();

/** "1475.10" */
export const amount = (cents: number): string => (cents / 100).toFixed(2);

/** "$1,475.10", and "−$3.20" for less than nothing. */
export const money = (cents: number): string => `${cents < 0 ? "−" : ""}${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Math.abs(cents) / 100)}`;

/** What someone reading the figures should know, for the page and the PDF alike. */
export function statementNotes({ failed, pending_cents: pending, start_cents: start, left_cents: left, additions }: Pick<Statement, "failed" | "pending_cents" | "start_cents" | "left_cents" | "additions">): string[] {
  return [
    ...(failed.cents > 0 ? [`${money(failed.cents)} of what was spent went on ${failed.jobs} ${failed.jobs === 1 ? "job" : "jobs"} that failed.`] : []),
    ...(pending > 0 ? [`${money(pending)} for jobs still in progress isn’t counted yet.`] : []),
    ...(start === null ? ["Money added wasn’t recorded by date yet, so this month shows spending only."] : []),
    ...(left !== null || additions.length > 0 ? ["ETH is counted at what it was worth when it arrived, so what was left can differ from Funding."] : []),
  ];
}
