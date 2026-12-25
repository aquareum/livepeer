import { randomUUID } from "node:crypto";

import type { MediaItem, MediaKind, ReportedResult, ReportReason, ResultReport } from "@livepeer/api-client";

export interface StoredResultReport extends ResultReport {
  mediaId: string;
  /** The workspace whose library it is in. Null: the reporter's own. */
  workspaceId: string | null;
  /** Who reported it, so one person can't flood the queue. Null once their account is deleted. Never sent to anyone. */
  reporter: string | null;
}

/** Where reports of results are kept. */
export interface ResultReportStore {
  /** Files a report and answers with it as kept. A second open one of the same result by the same person changes the first. */
  file(report: StoredResultReport): Promise<StoredResultReport>;
  find(id: string): Promise<StoredResultReport | null>;
  all(): Promise<StoredResultReport[]>;
  /** How many are open. */
  waiting(): Promise<number>;
  /** Decides an open report. Removed closes every other open report of the same result with it. */
  decide(id: string, outcome: "dismissed" | "removed"): Promise<StoredResultReport | null>;
  /** Takes a person's id off their reports. */
  forget(userId: string): Promise<void>;
}

/** Where a reported result is, whoever's library it is in. */
export type ResultPlace = Pick<StoredResultReport, "mediaId" | "workspaceId" | "reporter">;

/** The libraries reported results are in. */
export interface ReportedLibrary {
  /** The words it was made from, and its file with an address it can be read at now. Null when it is no longer there. */
  open(place: ResultPlace): Promise<{ prompt: string | null; file: { kind: MediaKind; address: string } | null } | null>;
  /** Deletes it from the library it is in, as its owner would. */
  remove(place: ResultPlace): Promise<void>;
}

/** Reports of what people made. Unlike a shared character a result is private, so it is opened for the operator only while its report is. */
export interface ResultReports {
  report(from: { userId: string; workspaceId: string | null }, item: Pick<MediaItem, "id" | "kind" | "app">, reason: ReportReason, note: string | null): Promise<ResultReport>;
  waiting(): Promise<number>;
  /** Every report, open ones first, newest first. `mayOpen` is whether the caller decides reports: without it the result stays closed. */
  list(mayOpen: boolean): Promise<ReportedResult[]>;
  /** An address the reported file can be read at now. Null once the report is decided or the file is gone. */
  file(id: string): Promise<string | null>;
  /**
   * The operator's decision. Removing deletes the result from the library it is in. A report that was already
   * decided is answered as it stands: deciding it again never reaches the library.
   */
  resolve(id: string, outcome: "dismissed" | "removed"): Promise<ResultReport | null>;
  /** Forgets a deleted account: its reports stay without saying who sent them. */
  forget(userId: string): Promise<void>;
}

const publicReport = ({ mediaId: _mediaId, workspaceId: _workspaceId, reporter: _reporter, ...report }: StoredResultReport): ResultReport => report;
const CLOSED = { there: false, prompt: null, image: null, video: null, audio: null };

/** `fileAt` is where the console reads a report's file, so the library's own address is never given to the operator. */
export function resultReports(store: ResultReportStore, library: ReportedLibrary, fileAt: (id: string) => string, now: () => Date = () => new Date()): ResultReports {
  const reviewed = async (entry: StoredResultReport): Promise<ReportedResult> => {
    const report = publicReport(entry);
    const found = entry.state === "open" ? await library.open(entry) : null;
    if (!found) return { ...report, ...CLOSED };
    return { ...report, ...CLOSED, there: true, prompt: found.prompt, ...(found.file ? { [found.file.kind]: fileAt(entry.id) } : {}) };
  };
  return {
    async report({ userId, workspaceId }, item, reason, note) {
      return publicReport(await store.file({ id: `rep_${randomUUID()}`, mediaId: item.id, workspaceId, kind: item.kind, app: item.app, reason, note, created_at: now().toISOString(), state: "open", reporter: userId }));
    },
    waiting: () => store.waiting(),
    async list(mayOpen) {
      const all = (await store.all()).sort((a, b) => Number(b.state === "open") - Number(a.state === "open") || b.created_at.localeCompare(a.created_at));
      return mayOpen ? Promise.all(all.map(reviewed)) : all.map((entry) => ({ ...publicReport(entry), ...CLOSED }));
    },
    async file(id) {
      const entry = await store.find(id);
      return entry?.state === "open" ? ((await library.open(entry))?.file?.address ?? null) : null;
    },
    async resolve(id, outcome) {
      const entry = await store.find(id);
      if (!entry) return null;
      if (entry.state !== "open") return publicReport(entry);
      // The file first: if storage doesn't answer the report stays open, and nobody is told it is gone when it isn't.
      if (outcome === "removed") await library.remove(entry);
      return publicReport((await store.decide(id, outcome)) ?? entry);
    },
    forget: (userId) => store.forget(userId),
  };
}
