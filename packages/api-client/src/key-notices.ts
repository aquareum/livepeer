import { ApiKeyRefused } from "./api-keys";
import type { GenerationFailureCode } from "./types";

/**
 * Telling a shared key's app that a generation has ended (`docs/api-keys.md`, section 13), so its server
 * doesn't have to keep asking. An owner gives a key one address. The instance calls it, signed as Standard
 * Webhooks describes, once for each generation the key started.
 */

/** What a notice says: which generation, and how it ended. Never what was asked for, or where to see what was made. */
export interface GenerationNotice {
  type: "generation.succeeded" | "generation.failed" | "test";
  /** When it ended. */
  timestamp: string;
  /** Null for a test. */
  data: { id: string; state: "succeeded" | "failed"; media_id: string | null; failure_code: GenerationFailureCode | null } | null;
}

/** What became of a notice. A problem reads on from "didn't arrive: " and holds nothing the receiver said. */
export type NoticeResult = { sent: true } | { sent: false; problem: string };

/** Makes one call. `id` is the same each time a notice is tried, so a receiver can tell it has it already. */
export type SendNotice = (to: { url: string; secret: string }, id: string, notice: GenerationNotice) => Promise<NoticeResult>;

/** Where a key's app is told, as the instance uses it. */
export interface KeyNoticeAddress {
  keyId: string;
  /** The account the key runs in, whose generations are told of. */
  accountId: string;
  url: string;
  /** `whsec_` and 32 random bytes in base64. */
  secret: string;
}

/** Where a key's app is told, as an owner sees it. */
export interface KeyNoticesState {
  /** All of the address that is shown: the rest can be a secret. */
  host: string;
  /** When one was last sent. Null: none yet. */
  last_at: string | null;
  /** Why the last one didn't arrive. */
  problem: string | null;
}

export interface KeyNoticeStore {
  /** Every address in use. */
  addresses(): Promise<KeyNoticeAddress[]>;
  /** Whether an account's app is told of anything. */
  has(accountId: string): Promise<boolean>;
  states(): Promise<Record<string, KeyNoticesState>>;
  /** Gives a key an address, in place of any it had. Nothing has been sent to it yet. */
  put(address: KeyNoticeAddress, host: string): Promise<void>;
  /** Takes the address away, and drops what was still to be told, so one given later isn't sent old news. */
  remove(keyId: string): Promise<void>;
  noted(keyId: string, at: string, problem: string | null): Promise<void>;
  /** The address, for the one caller that may send it a test now. Null for anyone else, and with no address. */
  claimTest(keyId: string, at: string, unlessSince: string): Promise<KeyNoticeAddress | null>;
}

export interface KeyNotices {
  /** By the key's id. A key that isn't there has no address. */
  states(): Promise<Record<string, KeyNoticesState>>;
  /** Refuses an address that can't be used with `ApiKeyRefused`. The secret is in the answer and nowhere else afterwards. */
  set(key: { id: string; account_id: string }, url: string): Promise<{ state: KeyNoticesState; secret: string }>;
  remove(keyId: string): Promise<void>;
  test(keyId: string): Promise<NoticeResult>;
}

const TEST_EVERY_MS = 10_000;
const MAX_ADDRESS = 2000;

/**
 * An address as it will be called, or why it can't be. It has to be a name and not a number, so that every call
 * looks it up and can be held to the public internet (`apps/web/lib/key-notices/send.ts`).
 */
export function noticeAddress(typed: string): { ok: true; url: URL } | { ok: false; problem: string } {
  const text = typed.trim();
  const url = text.length <= MAX_ADDRESS && URL.canParse(text) ? new URL(text) : null;
  if (url?.protocol !== "https:") return { ok: false, problem: "Give a full address that starts with https://." };
  if (url.username || url.password) return { ok: false, problem: "Leave the name and password out of the address. Each notice is signed instead." };
  if (/^[\d.]+$/.test(url.hostname) || url.hostname.startsWith("[")) return { ok: false, problem: "Use the server's name, such as api.example.com, and not its number." };
  url.hash = "";
  return { ok: true, url };
}

function newSecret(): string {
  return `whsec_${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))}`;
}

export function createKeyNotices({ store, send, now = Date.now }: { store: KeyNoticeStore; send: SendNotice; now?: () => number }): KeyNotices {
  const iso = (ms: number): string => new Date(ms).toISOString();
  return {
    states: () => store.states(),
    async set(key, typed) {
      const address = noticeAddress(typed);
      if (!address.ok) throw new ApiKeyRefused("address", address.problem);
      const { href, host } = address.url;
      const secret = newSecret();
      await store.put({ keyId: key.id, accountId: key.account_id, url: href, secret }, host);
      return { state: { host, last_at: null, problem: null }, secret };
    },
    remove: (keyId) => store.remove(keyId),
    async test(keyId) {
      const at = now();
      const address = await store.claimTest(keyId, iso(at), iso(at - TEST_EVERY_MS));
      if (!address) {
        const kept = (await store.addresses()).some((one) => one.keyId === keyId);
        return { sent: false, problem: kept ? "one was sent a moment ago" : "the key has no address" };
      }
      const result = await send(address, `msg_${crypto.randomUUID()}`, { type: "test", timestamp: iso(at), data: null });
      await store.noted(keyId, iso(now()), result.sent ? null : result.problem);
      return result;
    },
  };
}

/** Keeps addresses in memory: tests and sample data. An instance keeps them sealed in its database. */
export function memoryKeyNoticeStore(): KeyNoticeStore {
  const rows = new Map<string, { address: KeyNoticeAddress; state: KeyNoticesState; testedAt: string | null }>();
  return {
    addresses: async () => [...rows.values()].map((row) => ({ ...row.address })),
    has: async (accountId) => [...rows.values()].some((row) => row.address.accountId === accountId),
    states: async () => Object.fromEntries([...rows].map(([id, row]) => [id, { ...row.state }])),
    async put(address, host) {
      rows.set(address.keyId, { address: { ...address }, state: { host, last_at: null, problem: null }, testedAt: null });
    },
    async remove(keyId) {
      rows.delete(keyId);
    },
    async noted(keyId, at, problem) {
      const row = rows.get(keyId);
      if (row) Object.assign(row.state, { last_at: at, problem });
    },
    async claimTest(keyId, at, unlessSince) {
      const row = rows.get(keyId);
      if (!row || (row.testedAt !== null && row.testedAt > unlessSince)) return null;
      row.testedAt = at;
      return { ...row.address };
    },
  };
}
