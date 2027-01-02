import type { ObjectStorage } from "@livepeer/storage/types";

import { measureClip, shapeOf, type Clip } from "./clip";
import type { UploadRequest, UploadTicket } from "./types";

/** Why a file was turned away, in words for the person who chose it. */
export class UploadRefused extends Error {
  readonly code: "unsupported_type" | "too_large" | "empty" | "not_received" | "uploads_unavailable" | "account_required";

  constructor(code: UploadRefused["code"], message: string) {
    super(message);
    this.name = "UploadRefused";
    this.code = code;
  }
}

const MEGABYTE = 1024 * 1024;

/** What can be sent, and how large. Pictures in the formats every client can show; video as phones record it. */
export const UPLOAD_RULES = {
  image: { types: ["image/jpeg", "image/png", "image/webp"], maxBytes: 20 * MEGABYTE, say: "A picture can be up to 20 MB. Use a JPEG, PNG or WebP." },
  video: { types: ["video/mp4", "video/quicktime", "video/webm"], maxBytes: 200 * MEGABYTE, say: "A video can be up to 200 MB. Use an MP4, MOV or WebM." },
} as const;

/** How long the address a file is sent to is good for. */
const SEND_SECONDS = 15 * 60;
/** How long after it was asked for an upload can still be completed. Past this it is abandoned and swept. */
const COMPLETE_MS = 60 * 60_000;
/** How long the address a file is read from is good for. */
export const READ_SECONDS = 5 * 60;
/** How many abandoned uploads one sweep removes. */
const SWEEP = 50;

/** Whose a file is: the person who sent it, and the workspace they were working in, by the provider's ids. */
export interface MediaAccount {
  userId: string;
  workspaceId: string | null;
}

/**
 * The library a file or an account is of. Someone's own workspace has their own id, so what they sent before there
 * were workspaces, which names none, is in it with what they send now.
 */
const libraryOf = (userId: string, workspaceId: string | null): string => workspaceId ?? userId;

/** One upload as the instance records it: a ticket while `pending`, a file in the library once `stored`. */
export interface UploadRecord {
  /** The ticket's id. */
  id: string;
  /** The library item's id, which is also the address the file is read at. */
  media_id: string;
  user_id: string;
  workspace_id: string | null;
  kind: UploadRequest["kind"];
  content_type: string;
  size_bytes: number;
  title: string;
  aspect: "16:9" | "9:16" | "1:1";
  /** Where the file is in storage. */
  object_key: string;
  state: "pending" | "stored";
  /** Sent from a device to the library, made by a job, or sent to be a character's picture. */
  source: "upload" | "generation" | "character";
  /** What a made file was asked for with. Null for an upload. */
  app: string | null;
  prompt: string | null;
  /** A video's length, size and frame rate, read from the file. Null for a picture, and for one not read or that doesn't say. */
  clip: Clip | null;
  /** When whoever added it shared it with everyone in its workspace. Null: it is theirs alone. */
  shared_at: string | null;
  created_at: string;
  /** Until when a pending upload can be completed. */
  expires_at: string;
}

/** Where upload records are kept: Postgres in the instance, memory in tests. It keeps, finds and removes; the rules are in the store. */
export interface UploadRecords {
  insert(record: UploadRecord): Promise<void>;
  /** Adds a record, or answers with the one already there under its id. */
  insertOnce(record: UploadRecord): Promise<UploadRecord>;
  find(id: string): Promise<UploadRecord | null>;
  findStoredMedia(mediaId: string): Promise<UploadRecord | null>;
  /** Marks a pending upload stored. Answers with the record as it now is, or null when there is none. */
  markStored(id: string): Promise<UploadRecord | null>;
  /** Keeps what was read of a video. */
  setClip(id: string, clip: Clip): Promise<void>;
  /** Shares a stored file with its workspace (`at`), or takes it back (null). */
  setShared(mediaId: string, at: string | null): Promise<void>;
  /** An account's stored files, newest first: a workspace's, or with none the person's own. Someone's own workspace has their id, and holds both. Characters' pictures included. */
  listStored(account: MediaAccount): Promise<UploadRecord[]>;
  /** Everything a person added, in every library. */
  listAddedBy(userId: string): Promise<UploadRecord[]>;
  /** Pending uploads that could no longer be completed at `now`, oldest first. */
  abandoned(now: Date, limit: number): Promise<UploadRecord[]>;
  /** How many files every account's library holds between them, and their size. */
  stored(): Promise<{ files: number; bytes: number }>;
  delete(id: string): Promise<void>;
}

/** A file in the library, as the store knows it. The client makes the library item from this. */
export interface StoredMedia {
  id: string;
  kind: UploadRequest["kind"];
  title: string;
  aspect: "16:9" | "9:16" | "1:1";
  content_type: string;
  size_bytes: number;
  source: UploadRecord["source"];
  app: string | null;
  prompt: string | null;
  /** A video's length, size and frame rate, when they are known. */
  clip: Clip | null;
  created_at: string;
  /** The user who sent it, or made it, by the provider's id. */
  added_by: string;
  /** The workspace it is in. Null: the person's own library. */
  workspace_id: string | null;
  /** Whether everyone in that workspace has it. */
  shared: boolean;
}

/** A file a job made, for its account's library. */
export interface MadeMedia {
  generationId: string;
  kind: UploadRequest["kind"];
  app: string;
  prompt: string;
  aspect: UploadRecord["aspect"];
  bytes: Uint8Array;
  contentType: string;
}

/**
 * The instance's own files: what people send from a device. The bytes go from the client straight to object
 * storage and never through here; this hands out leave to send one file, checks what arrived, and keeps the
 * record that puts it in a library.
 */
export interface MediaStore {
  /** Checks a file before it is sent and answers with where to send it. Throws `UploadRefused`. */
  requestUpload(account: MediaAccount, request: UploadRequest): Promise<UploadTicket>;
  /**
   * Confirms the file a ticket was given for is in storage as declared. Null when the ticket isn't this
   * account's, is unknown or has lapsed. Safe to repeat. Throws `UploadRefused` when the file isn't there or
   * isn't what was declared.
   */
  completeUpload(account: MediaAccount, uploadId: string): Promise<StoredMedia | null>;
  /** The account's library. A character's own pictures are not in it. */
  list(account: MediaAccount): Promise<StoredMedia[]>;
  /** One stored file, whoever asks. Null when there is none. For the instance's own rules, never for showing. */
  find(mediaId: string): Promise<StoredMedia | null>;
  /** A video's length, size and frame rate, read from the file when they aren't known yet. Null when it doesn't say, or there is no such file. */
  clipOf(mediaId: string): Promise<Clip | null>;
  /** Keeps what a job made and puts it in the account's library. Keeping the same generation again answers with the same file. */
  keepMade(account: MediaAccount, made: MadeMedia): Promise<StoredMedia>;
  /** An address the file can be read from for a few minutes, or for as long as is asked. Null when there is no such file. */
  urlFor(mediaId: string, forSeconds?: number): Promise<string | null>;
  remove(account: MediaAccount, mediaId: string): Promise<boolean>;
  /** Shares a file with its workspace, or takes it back. False when it isn't in this account, or someone else added it. */
  share(account: MediaAccount, mediaId: string, shared: boolean): Promise<boolean>;
  /**
   * Removes what goes with a person's account: their own library, what they never shared anywhere else, and the
   * libraries of `workspaces`, which went with them. Answers with what they shared, which stays where it is.
   */
  forget(userId: string, workspaces?: ReadonlyArray<string>): Promise<{ removed: number; left: string[] }>;
  /** How many files the instance keeps in every library, and their size. */
  stored(): Promise<{ files: number; bytes: number }>;
  /** Removes uploads that were asked for and never completed. Answers with how many. */
  sweep(): Promise<number>;
}

const token = (): string => globalThis.crypto.randomUUID().replace(/-/g, "");

function titleFor(name: string, kind: UploadRequest["kind"]): string {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!base) return kind === "image" ? "Uploaded picture" : "Uploaded video";
  return base.length > 60 ? `${base.slice(0, 58)}…` : base;
}

/** A made file is called by the start of what was asked for. */
function titleFrom(prompt: string, kind: UploadRequest["kind"]): string {
  const words = prompt.trim().split(/\s+/).slice(0, 6).join(" ");
  if (!words) return kind === "image" ? "Picture" : "Video";
  const whole = words.length > 60 ? words.slice(0, 58) : words;
  return whole.length < prompt.trim().length ? `${whole}…` : whole;
}

const stored = (record: UploadRecord): StoredMedia => ({ id: record.media_id, kind: record.kind, title: record.title, aspect: record.aspect, content_type: record.content_type, size_bytes: record.size_bytes, source: record.source, app: record.app, prompt: record.prompt, clip: record.clip, created_at: record.created_at, added_by: record.user_id, workspace_id: record.workspace_id, shared: record.shared_at !== null });
const owns = (account: MediaAccount, record: UploadRecord): boolean => libraryOf(record.user_id, record.workspace_id) === libraryOf(account.userId, account.workspaceId);
/** Told by name: the storage package is not loaded here, so this file stays safe to bundle for a browser. */
const unavailable = (cause: unknown): boolean => cause instanceof Error && cause.name === "StorageUnavailable";

export function createMediaStore(options: { records: UploadRecords; storage: ObjectStorage; now?: () => number }): MediaStore {
  const { records, storage } = options;
  const now = options.now ?? Date.now;

  /** Reads what a video is and keeps it with its record. One sent before this was read is read the first time it is asked about. */
  const measured = async (record: UploadRecord): Promise<Clip | null> => {
    if (record.kind !== "video" || record.clip) return record.clip;
    const clip = await measureClip(async (start, end) => (await storage.read(record.object_key, start, end)) ?? new Uint8Array(), record.size_bytes);
    if (clip) await records.setClip(record.id, clip);
    return clip;
  };

  const discard = async (record: UploadRecord): Promise<void> => {
    await storage.remove(record.object_key);
    await records.delete(record.id);
  };
  const sweep = async (limit: number): Promise<number> => {
    let removed = 0;
    for (const record of await records.abandoned(new Date(now()), limit)) {
      try {
        await discard(record);
        removed += 1;
      } catch {
        // Storage didn't answer: the record stays, so the file is found again on the next round.
      }
    }
    return removed;
  };

  return {
    async requestUpload(account, request) {
      const rules = UPLOAD_RULES[request.kind];
      const type = request.content_type.toLowerCase().split(";")[0]?.trim() ?? "";
      if (!(rules.types as readonly string[]).includes(type)) throw new UploadRefused("unsupported_type", rules.say);
      if (!Number.isInteger(request.size_bytes) || request.size_bytes <= 0) throw new UploadRefused("empty", "That file is empty.");
      if (request.size_bytes > rules.maxBytes) throw new UploadRefused("too_large", rules.say);
      const forCharacter = request.purpose === "character";
      if (forCharacter && request.kind !== "image") throw new UploadRefused("unsupported_type", UPLOAD_RULES.image.say);

      // A few of what others abandoned are tidied as each new upload is asked for, so a host with nothing
      // running between requests is tidied too.
      await sweep(5).catch(() => 0);

      const id = `upl_${token()}`;
      const at = now();
      const key = `uploads/${id}`;
      let leave;
      try {
        leave = await storage.signPut(key, { contentType: type, contentLength: request.size_bytes, expiresInSeconds: SEND_SECONDS });
      } catch (cause) {
        if (unavailable(cause)) throw new UploadRefused("uploads_unavailable", "This service can't take files yet. Its operator needs to set up storage.");
        throw cause;
      }
      await records.insert({ id, media_id: `med_${token()}`, user_id: account.userId, workspace_id: account.workspaceId, kind: request.kind, content_type: type, size_bytes: request.size_bytes, title: titleFor(request.name, request.kind), aspect: request.aspect ?? "16:9", object_key: key, state: "pending", source: forCharacter ? "character" : "upload", app: null, prompt: null, clip: null, shared_at: null, created_at: new Date(at).toISOString(), expires_at: new Date(at + COMPLETE_MS).toISOString() });
      return { id, url: leave.url, method: leave.method, headers: leave.headers, max_bytes: rules.maxBytes, expires_at: new Date(at + SEND_SECONDS * 1000).toISOString() };
    },

    async completeUpload(account, uploadId) {
      const record = await records.find(uploadId);
      if (!record || !owns(account, record) || record.user_id !== account.userId) return null;
      if (record.state === "stored") return stored(record);
      if (Date.parse(record.expires_at) < now()) return null;

      const held = await storage.head(record.object_key);
      if (!held) throw new UploadRefused("not_received", "The file didn't arrive. Send it again.");
      // Storage refuses a file that isn't the length and type its address was signed for. This is the
      // instance checking for itself rather than taking that on trust.
      if (held.size !== record.size_bytes || held.contentType !== record.content_type) {
        await discard(record);
        const rules = UPLOAD_RULES[record.kind];
        if (held.size > rules.maxBytes) throw new UploadRefused("too_large", rules.say);
        if (held.contentType !== record.content_type) throw new UploadRefused("unsupported_type", rules.say);
        throw new UploadRefused("not_received", "That isn't the file that was asked about. Choose it again.");
      }
      const marked = await records.markStored(uploadId);
      // It is in the library either way: what it is gets asked again when something needs to know.
      return marked ? stored({ ...marked, clip: await measured(marked).catch(() => null) }) : null;
    },

    async keepMade(account, made) {
      const key = `generated/${made.generationId}`;
      // The file first: a record is never in a library without its file. Both are named by the generation, so
      // a second try after a half-finished one replaces the same file and finds the same record.
      await storage.write(key, made.bytes, made.contentType);
      const at = new Date(now()).toISOString();
      const clip = made.kind === "video" ? await measureClip(async (start, end) => made.bytes.subarray(start, end + 1), made.bytes.byteLength) : null;
      return stored(await records.insertOnce({ id: made.generationId, media_id: `med_${token()}`, user_id: account.userId, workspace_id: account.workspaceId, kind: made.kind, content_type: made.contentType, size_bytes: made.bytes.byteLength, title: titleFrom(made.prompt, made.kind), aspect: clip ? shapeOf(clip) : made.aspect, object_key: key, state: "stored", source: "generation", app: made.app, prompt: made.prompt, clip, shared_at: null, created_at: at, expires_at: at }));
    },

    async list(account) {
      return (await records.listStored(account)).filter((record) => record.source !== "character").map(stored);
    },

    async find(mediaId) {
      const record = await records.findStoredMedia(mediaId);
      return record ? stored(record) : null;
    },

    async clipOf(mediaId) {
      const record = await records.findStoredMedia(mediaId);
      return record ? measured(record) : null;
    },

    async urlFor(mediaId, forSeconds = READ_SECONDS) {
      const record = await records.findStoredMedia(mediaId);
      return record ? storage.signGet(record.object_key, { expiresInSeconds: forSeconds }) : null;
    },

    async remove(account, mediaId) {
      const record = await records.findStoredMedia(mediaId);
      if (!record || !owns(account, record)) return false;
      await discard(record);
      return true;
    },

    async share(account, mediaId, shared) {
      const record = await records.findStoredMedia(mediaId);
      if (!record || !owns(account, record) || record.user_id !== account.userId) return false;
      await records.setShared(mediaId, shared ? new Date(now()).toISOString() : null);
      return true;
    },

    async forget(userId, workspaces = []) {
      const gone = new Set([userId, ...workspaces]);
      const libraries = await Promise.all([...gone].map((id) => records.listStored({ userId: id, workspaceId: id })));
      const elsewhere = (await records.listAddedBy(userId)).filter((record) => !gone.has(libraryOf(record.user_id, record.workspace_id)));
      const going = [...libraries.flat(), ...elsewhere.filter((record) => record.shared_at === null)];
      for (const record of going) await discard(record);
      return { removed: going.length, left: elsewhere.filter((record) => record.shared_at !== null).map((record) => record.media_id) };
    },

    stored: () => records.stored(),

    sweep: () => sweep(SWEEP),
  };
}

/** Upload records held in memory, for tests and for a client that was given no store. */
export function memoryUploadRecords(): UploadRecords {
  const rows = new Map<string, UploadRecord>();
  const newestFirst = (a: UploadRecord, b: UploadRecord): number => b.created_at.localeCompare(a.created_at);
  return {
    async insert(record) {
      rows.set(record.id, { ...record });
    },
    async insertOnce(record) {
      if (!rows.has(record.id)) rows.set(record.id, { ...record });
      return { ...(rows.get(record.id) as UploadRecord) };
    },
    async find(id) {
      const row = rows.get(id);
      return row ? { ...row } : null;
    },
    async findStoredMedia(mediaId) {
      const row = [...rows.values()].find((entry) => entry.media_id === mediaId && entry.state === "stored");
      return row ? { ...row } : null;
    },
    async markStored(id) {
      const row = rows.get(id);
      if (!row) return null;
      row.state = "stored";
      return { ...row };
    },
    async setClip(id, clip) {
      const row = rows.get(id);
      if (row) row.clip = clip;
    },
    async setShared(mediaId, at) {
      for (const row of rows.values()) if (row.media_id === mediaId) row.shared_at = at;
    },
    async listAddedBy(userId) {
      return [...rows.values()].filter((row) => row.state === "stored" && row.user_id === userId).map((row) => ({ ...row }));
    },
    async listStored(account) {
      return [...rows.values()]
        .filter((row) => row.state === "stored" && owns(account, row))
        .sort(newestFirst)
        .map((row) => ({ ...row }));
    },
    async abandoned(at, limit) {
      return [...rows.values()]
        .filter((row) => row.state === "pending" && Date.parse(row.expires_at) < at.getTime())
        .sort((a, b) => a.expires_at.localeCompare(b.expires_at))
        .slice(0, limit)
        .map((row) => ({ ...row }));
    },
    async stored() {
      const kept = [...rows.values()].filter((row) => row.state === "stored");
      return { files: kept.length, bytes: kept.reduce((total, row) => total + row.size_bytes, 0) };
    },
    async delete(id) {
      rows.delete(id);
    },
  };
}
