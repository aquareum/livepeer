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
  /** For a reply: its words and the message it answers. Null once it is decided. */
  reply: string | null;
  asked: string | null;
}

/** Where reports of results are kept. */
export interface ResultReportStore {
  /**
   * Files a report and answers with it as kept. A second open one of the same result by the same person changes the
   * first. Null when it would be a new one and the person already has `limit` open. A null limit is none.
   */
  file(report: StoredResultReport, limit: number | null): Promise<StoredResultReport | null>;
  find(id: string): Promise<StoredResultReport | null>;
  all(): Promise<StoredResultReport[]>;
  /** How many are open. */
  waiting(): Promise<number>;
  /** Decides an open report and erases a reply's words. Removed closes every other open report of the same result with it. */
  decide(id: string, outcome: "dismissed" | "removed"): Promise<StoredResultReport | null>;
  /** Takes a person's id off their reports, and the words of the replies they reported. */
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

/** A reply in a chat, with the message it answers. */
export interface ReportedReply {
  conversationId: string;
  messageId: string;
  text: string;
  asked: string | null;
}

/** A reply is kept by whoever got it, so there is nothing here to delete. */
export class ReplyIsNotKept extends Error {
  override name = "ReplyIsNotKept";
}

/** The most reports of their own one person can have open. They are never named, so the team couldn't stop a flood itself. */
export const MAX_OPEN_REPORTS = 20;

/** They have as many reports open as one person can. */
export class TooManyReports extends Error {
  override name = "TooManyReports";
  override message = `You have ${MAX_OPEN_REPORTS} reports waiting for a decision, which is the most one person can have. You can send more once some are decided.`;
}

/** Reports of what people made. Unlike a shared character a result is private, so it is opened for the operator only while its report is. */
export interface ResultReports {
  report(from: ReportSender, item: Pick<MediaItem, "id" | "kind" | "app">, words: ReportWords): Promise<ResultReport>;
  /** Reports a reply. Its words are kept with the report until it is decided: the conversation may be on a device alone. */
  reportReply(from: ReportSender, reply: ReportedReply, words: ReportWords): Promise<ResultReport>;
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
   * decided is answered as it stands: deciding it again never reaches the library. A reply can only be dismissed.
   */
  resolve(id: string, outcome: "dismissed" | "removed"): Promise<ResultReport | null>;
  /** Forgets a deleted account: its reports stay without saying who sent them. */
  forget(userId: string): Promise<void>;
}

const publicReport = ({ mediaId: _mediaId, workspaceId: _workspaceId, reporter: _reporter, key: _key, reply: _reply, asked: _asked, ...report }: StoredResultReport): ResultReport => report;
const CLOSED = { there: false, prompt: null, reply: null, image: null, video: null, audio: null };

/** `fileAt` is where the console reads a report's file, so the library's own address is never given to the operator. */
export function resultReports(store: ResultReportStore, library: ReportedLibrary, fileAt: (id: string) => string, now: () => Date = () => new Date()): ResultReports {
  // A person who reported something themselves is never named. An app's key is, so the team knows whom to talk to.
  const accountOf = ({ key, reporter }: StoredResultReport): string | null => (key !== null && reporter !== null && !isSharedAccount(reporter) ? reporter : null);
  const reviewed = async (entry: StoredResultReport, mayOpen: boolean, known: Map<string, string>): Promise<ReportedResult> => {
    const account = accountOf(entry);
    const report = { ...publicReport(entry), sent_with: entry.key === null ? null : { name: entry.key, account_id: account, account_name: (account && known.get(account)) || null } };
    if (entry.kind === "reply") return mayOpen && entry.state === "open" && entry.reply !== null ? { ...report, ...CLOSED, there: true, prompt: entry.asked, reply: entry.reply } : { ...report, ...CLOSED };
    const found = mayOpen && entry.state === "open" ? await library.open(entry) : null;
    if (!found) return { ...report, ...CLOSED };
    return { ...report, ...CLOSED, there: true, prompt: found.prompt, ...(found.file ? { [found.file.kind]: fileAt(entry.id) } : {}) };
  };
  const file = async ({ id, workspaceId, key }: ReportSender, what: Pick<StoredResultReport, "mediaId" | "kind" | "app" | "reply" | "asked">, { reason, note, endUser }: ReportWords): Promise<ResultReport> => {
    const report: StoredResultReport = { id: `rep_${randomUUID()}`, ...what, workspaceId, reason, note, created_at: now().toISOString(), state: "open", reporter: id, key, end_user: key === null ? null : endUser };
    // An app reports for all its users, and the team sees whose key it is and can revoke it.
    const kept = await store.file(report, key === null ? MAX_OPEN_REPORTS : null);
    if (!kept) throw new TooManyReports();
    return publicReport(kept);
  };
  return {
    report: (from, item, words) => file(from, { mediaId: item.id, kind: item.kind, app: item.app, reply: null, asked: null }, words),
    reportReply: (from, { conversationId, messageId, text, asked }, words) => file(from, { mediaId: `${conversationId}/${messageId}`, kind: "reply", app: null, reply: text, asked }, words),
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
      return entry?.state === "open" && entry.kind !== "reply" ? ((await library.open(entry))?.file?.address ?? null) : null;
    },
    async resolve(id, outcome) {
      const entry = await store.find(id);
      if (!entry) return null;
      if (entry.state !== "open") return publicReport(entry);
      if (entry.kind === "reply" && outcome === "removed") throw new ReplyIsNotKept();
      // The file first: if storage doesn't answer the report stays open, and nobody is told it is gone when it isn't.
      if (outcome === "removed") await library.remove(entry);
      return publicReport((await store.decide(id, outcome)) ?? entry);
    },
    forget: (userId) => store.forget(userId),
  };
}
