import { randomUUID } from "node:crypto";

import { isSharedAccount, type MediaItem, type MediaKind, type ReportedResult, type ReportReason, type ResultReport } from "@livepeer/api-client";

export interface StoredResultReport extends ResultReport {
  mediaId: string;
  /** The workspace whose library it is in. Null: the reporter's own. */
  workspaceId: string | null;
  /** Whose account it was sent from, so one person can't flood the queue. Null once it is deleted. Shown only beside a key. */
  reporter: string | null;
  /** What the API key an app sent it with is called. Null when a person reported it themselves. */
  key: string | null;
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

/** Who is reporting: a person in Studio or through their agent, or an app with an API key. */
export interface ReportSender {
  /** The account it is sent from. */
  id: string;
  /** The workspace whose library they are working in. Null: their own. */
  workspaceId: string | null;
  /** What the API key is called, for an app. */
  key: string | null;
}

export interface ReportWords {
  reason: ReportReason;
  note: string | null;
  /** The app's own id for whichever of its users reported it. Kept only with a key. */
  endUser: string | null;
}

/** Reports of what people made. Unlike a shared character a result is private, so it is opened for the operator only while its report is. */
export interface ResultReports {
  report(from: ReportSender, item: Pick<MediaItem, "id" | "kind" | "app">, words: ReportWords): Promise<ResultReport>;
  /** A report as whoever sent it may follow it. Null when it isn't theirs. */
  sent(id: string, from: Pick<ReportSender, "id">): Promise<ResultReport | null>;
  waiting(): Promise<number>;
  /**
   * Every report, open ones first, newest first. `mayOpen` is whether the caller decides reports: without it the
   * result stays closed. `names` finds what the people whose keys sent some are called.
   */
  list(mayOpen: boolean, names: (ids: string[]) => Promise<Map<string, string>>): Promise<ReportedResult[]>;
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

const publicReport = ({ mediaId: _mediaId, workspaceId: _workspaceId, reporter: _reporter, key: _key, ...report }: StoredResultReport): ResultReport => report;
const CLOSED = { there: false, prompt: null, image: null, video: null, audio: null };

/** `fileAt` is where the console reads a report's file, so the library's own address is never given to the operator. */
export function resultReports(store: ResultReportStore, library: ReportedLibrary, fileAt: (id: string) => string, now: () => Date = () => new Date()): ResultReports {
  // A person who reported something themselves is never named. An app's key is, so the team knows whom to talk to.
  const accountOf = ({ key, reporter }: StoredResultReport): string | null => (key !== null && reporter !== null && !isSharedAccount(reporter) ? reporter : null);
  const reviewed = async (entry: StoredResultReport, mayOpen: boolean, known: Map<string, string>): Promise<ReportedResult> => {
    const account = accountOf(entry);
    const report = { ...publicReport(entry), sent_with: entry.key === null ? null : { name: entry.key, account_id: account, account_name: (account && known.get(account)) || null } };
    const found = mayOpen && entry.state === "open" ? await library.open(entry) : null;
    if (!found) return { ...report, ...CLOSED };
    return { ...report, ...CLOSED, there: true, prompt: found.prompt, ...(found.file ? { [found.file.kind]: fileAt(entry.id) } : {}) };
  };
  return {
    async report({ id, workspaceId, key }, item, { reason, note, endUser }) {
      return publicReport(await store.file({ id: `rep_${randomUUID()}`, mediaId: item.id, workspaceId, kind: item.kind, app: item.app, reason, note, created_at: now().toISOString(), state: "open", reporter: id, key, end_user: key === null ? null : endUser }));
    },
    async sent(id, from) {
      const entry = await store.find(id);
      return entry && entry.reporter === from.id ? publicReport(entry) : null;
    },
    waiting: () => store.waiting(),
    async list(mayOpen, names) {
      const all = (await store.all()).sort((a, b) => Number(b.state === "open") - Number(a.state === "open") || b.created_at.localeCompare(a.created_at));
      const accounts = [...new Set(all.flatMap((entry) => accountOf(entry) ?? []))];
      // Where sign-in doesn't answer, the queue still opens, with ids.
      const known = accounts.length > 0 ? await names(accounts).catch(() => new Map<string, string>()) : new Map<string, string>();
      return Promise.all(all.map((entry) => reviewed(entry, mayOpen, known)));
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
