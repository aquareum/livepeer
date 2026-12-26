import { servesStudio, takesReports } from "@livepeer/config/mode";
import type { ApiClient, MediaItem, ReportReason } from "@livepeer/api-client";
import type { InstanceConfig } from "@livepeer/config";

import type { AlertsAccess } from "../public-api/operations";
import type { Moderation } from "./moderation";
import type { ReportedReply, ResultReports } from "./results";

/** The two kinds of report, which the console shows as one queue. */
export interface ReportDesk {
  moderation: Moderation;
  results: ResultReports;
}

export const REPORT_REASONS: readonly ReportReason[] = ["sexual", "hateful", "violent", "impersonation", "spam", "other"];

/** What a report says, from whatever a browser or an API caller sent. Null when the reason isn't one we take. */
export function wordsOf(sentReason: unknown, sentNote: unknown): { reason: ReportReason; note: string | null } | null {
  const reason = REPORT_REASONS.find((entry) => entry === sentReason);
  return reason ? { reason, note: (typeof sentNote === "string" && sentNote.trim().slice(0, 500)) || null } : null;
}

type Where = Pick<InstanceConfig, "surfaces" | "content">;

/** Counts what is waiting. Where nobody can send a kind of report, an old one still open leads nowhere and isn't counted. */
export async function waitingReports(desk: ReportDesk, instance: Where): Promise<number> {
  const [characters, results] = await Promise.all([
    servesStudio(instance) && (instance.content?.characters ?? true) ? desk.moderation.reports().then((all) => all.filter((report) => report.state === "open").length) : 0,
    takesReports(instance) ? desk.results.waiting() : 0,
  ]);
  return characters + results;
}

/** Files a report and tells the people who run the instance. Changing one's own open report is not a new one, and tells nobody. */
export async function fileReport<T>(desk: ReportDesk, instance: Where, alerts: Pick<AlertsAccess, "reportFiled">, file: () => Promise<T>): Promise<T> {
  const before = await waitingReports(desk, instance);
  const report = await file();
  const after = await waitingReports(desk, instance);
  if (after > before) alerts.reportFiled(after);
  return report;
}

/**
 * Something made here that the caller can report: an item in the library they are working in that isn't a file
 * someone added. Null when there is none, so nobody can report, or have opened, what isn't theirs to see.
 */
export const reportableResult = async (client: Pick<ApiClient, "listMedia">, mediaId: string): Promise<MediaItem | null> =>
  (await client.listMedia()).data.find((entry) => entry.id === mediaId && entry.source !== "upload") ?? null;

/** The most of a reply, and of the message it answers, that a report carries. */
const REPLY_CHARS = 8000;
const wordsIn = (value: unknown): string | null => (typeof value === "string" && value.trim().slice(0, REPLY_CHARS)) || null;

/**
 * A reply the caller can report, with the message it answers. The instance's own copy of the conversation comes
 * first. It keeps one only for a while, and carries one on from its last messages alone, so for the rest the words are
 * the ones the device sent. Null when there are none.
 */
export async function reportableReply(client: Pick<ApiClient, "getConversation">, conversationId: string, messageId: string, sent: { text: unknown; asked: unknown }): Promise<ReportedReply | null> {
  const messages = (await client.getConversation(conversationId)).data?.messages ?? [];
  const index = messages.findIndex((message) => message.id === messageId);
  const reply = messages[index];
  // Only the agent's replies: a person's own message isn't something made here.
  if (reply?.role === "user") return null;
  const text = wordsIn(reply ? reply.text : sent.text);
  if (!text) return null;
  const asked = reply ? messages.slice(0, index).findLast((message) => message.role === "user")?.text : sent.asked;
  return { conversationId, messageId, text, asked: wordsIn(asked) };
}
