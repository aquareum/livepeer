"use client";

import type { MediaKind, ReportReason } from "@livepeer/api-client/types";
import { Sheet } from "@livepeer/ui";

import { ReportForm, type ReportOutcome } from "./report-form";

/** One of the agent's replies, with the message it answers. */
export interface ReplyToReport {
  conversationId: string;
  messageId: string;
  text: string;
  asked: string | null;
}

/** How something made here is reported. Absent for a guest, who has nobody to report as. */
export interface ResultReporting {
  /** The instance's name, so the person knows who reads the report. */
  instanceName: string;
  /** Sends a report of a library item. */
  report: (mediaId: string, reason: ReportReason, note: string | null) => Promise<ReportOutcome>;
  /** Sends a report of a reply in a chat. */
  reportReply: (reply: ReplyToReport, reason: ReportReason, note: string | null) => Promise<ReportOutcome>;
}

const WHAT: Record<MediaKind, string> = { image: "picture", video: "video", audio: "audio clip" };

/** What a person is told before they report something of their own: a result is private until they do. */
export const resultReportTitle = (kind: MediaKind): string => `Report this ${WHAT[kind]}`;
export const resultReportNote = (kind: MediaKind, instanceName: string): string =>
  `The people who run ${instanceName} will be able to open this ${WHAT[kind]} and read the words it was made from, until they've decided. Your name isn't shown.`;

export function ResultReportForm({ mediaId, kind, reporting, onDone }: { mediaId: string; kind: MediaKind; reporting: ResultReporting; onDone: () => void }) {
  return (
    <ReportForm
      question={`Why are you reporting this ${WHAT[kind]}?`}
      thanks={`Thanks. The people who run ${reporting.instanceName} will look at it. It stays in your library unless you or they delete it.`}
      report={(reason, note) => reporting.report(mediaId, reason, note)}
      onDone={onDone}
    />
  );
}

export function ResultReportSheet({ open, onOpenChange, mediaId, kind, reporting }: { open: boolean; onOpenChange: (open: boolean) => void; mediaId: string; kind: MediaKind; reporting: ResultReporting }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={resultReportTitle(kind)} description={resultReportNote(kind, reporting.instanceName)}>
      <ResultReportForm mediaId={mediaId} kind={kind} reporting={reporting} onDone={() => onOpenChange(false)} />
    </Sheet>
  );
}

export const REPLY_REPORT_TITLE = "Report this reply";

export function ReplyReportSheet({ open, onOpenChange, reply, reporting }: { open: boolean; onOpenChange: (open: boolean) => void; reply: ReplyToReport; reporting: ResultReporting }) {
  const { instanceName } = reporting;
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={REPLY_REPORT_TITLE} description={`The people who run ${instanceName} will be able to read this reply and the message it answers, until they've decided. Your name isn't shown.`}>
      <ReportForm
        question="Why are you reporting this reply?"
        thanks={`Thanks. The people who run ${instanceName} will look at it. It stays in this chat unless you delete the chat.`}
        report={(reason, note) => reporting.reportReply(reply, reason, note)}
        onDone={() => onOpenChange(false)}
      />
    </Sheet>
  );
}
