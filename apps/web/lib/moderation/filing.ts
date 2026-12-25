import { servesStudio } from "@livepeer/config/mode";
import type { ApiClient, MediaItem, ReportReason } from "@livepeer/api-client";
import type { InstanceConfig } from "@livepeer/config";

import type { AlertsAccess } from "../public-api/operations";
import type { Moderation } from "./moderation";
import type { ResultReports } from "./results";

/** The two kinds of report, which the console shows as one queue. */
export interface ReportDesk {
  moderation: Moderation;
  results: ResultReports;
}

/** How many reports are waiting. */
export interface WaitingReports {
  all: number;
  /** Those the console on a phone can show: it has no page for a reported result yet, only for a character. */
  onPhones: number;
}

export const REPORT_REASONS: readonly ReportReason[] = ["sexual", "hateful", "violent", "impersonation", "spam", "other"];

/** What a report says, from whatever a browser or an API caller sent. Null when the reason isn't one we take. */
export function wordsOf(sentReason: unknown, sentNote: unknown): { reason: ReportReason; note: string | null } | null {
  const reason = REPORT_REASONS.find((entry) => entry === sentReason);
  return reason ? { reason, note: (typeof sentNote === "string" && sentNote.trim().slice(0, 500)) || null } : null;
}

type Where = Pick<InstanceConfig, "surfaces" | "content">;

/** Counts what is waiting. Where nobody can send a kind of report, an old one still open leads nowhere and isn't counted. */
export async function waitingReports(desk: ReportDesk, instance: Where): Promise<WaitingReports> {
  if (!servesStudio(instance)) return { all: 0, onPhones: 0 };
  const [characters, results] = await Promise.all([
    (instance.content?.characters ?? true) ? desk.moderation.reports().then((all) => all.filter((report) => report.state === "open").length) : 0,
    desk.results.waiting(),
  ]);
  return { all: characters + results, onPhones: characters };
}

/** Files a report and tells the people who run the instance. Changing one's own open report is not a new one, and tells nobody. */
export async function fileReport<T>(desk: ReportDesk, instance: Where, alerts: Pick<AlertsAccess, "reportFiled">, file: () => Promise<T>): Promise<T> {
  const before = await waitingReports(desk, instance);
  const report = await file();
  const after = await waitingReports(desk, instance);
  if (after.all > before.all) alerts.reportFiled(after);
  return report;
}

/**
 * Something made here that a person can report: an item in the library they are working in that isn't a file someone
 * added. Null when there is no such item there, so nobody can report, or have opened, what isn't theirs to see.
 */
export async function reportableResult(client: Pick<ApiClient, "listMedia" | "listAccounts">, userId: string, mediaId: string): Promise<{ item: MediaItem; workspaceId: string | null } | null> {
  const [media, accounts] = await Promise.all([client.listMedia(), client.listAccounts()]);
  const item = media.data.find((entry) => entry.id === mediaId && entry.source !== "upload");
  const { current } = accounts.data;
  return item ? { item, workspaceId: current === userId ? null : current } : null;
}
