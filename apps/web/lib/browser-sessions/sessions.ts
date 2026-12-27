import "server-only";

import { createHmac, randomBytes } from "node:crypto";

import type { BrowserSession } from "@livepeer/api-client";

import { seal, unseal } from "../auth/seal";
import type { Identity, Session } from "../auth/types";
import type { BrowserRecord, BrowserSessionStore } from "./store";

/** Browser session tokens start with this, so a leaked one is recognisable. */
export const BROWSER_TOKEN_PREFIX = "aqb_";
/** A session ends after this long without use. Each use moves the end on. */
export const IDLE_DAYS = 30;
/**
 * A session that makes someone an operator on the identity provider's word ends this long after sign-in,
 * used or not: that word is read only at sign-in, so this is how long a role taken away there can linger.
 * The team list is read on every request and needs no such end.
 */
export const VOUCHED_DAYS = 30;
/** Last-used times are written at most this often, so most requests write nothing. */
const TOUCH_MS = 60 * 60 * 1000;
const DAY_MS = 86_400_000;

export interface BrowserSessions {
  /** A new session for someone who has just signed in. Answers the token for their cookie, which is kept nowhere else. */
  start(input: { identity: Identity; operatorSource?: Session["operatorSource"]; authenticatedAt?: number | null; builderKey: string | null; userAgent?: string | null }): Promise<{ token: string; session: Session }>;
  /** The session a token opens, if it still stands. Marks it used. */
  find(token: string): Promise<Session | null>;
  /** Keeps a change to the person's standing or the account they work in. False when the session has ended. */
  save(session: Session): Promise<boolean>;
  /** Notes that the session's person has just confirmed it was them, with a passkey. */
  confirm(id: string): Promise<void>;
  /** Ends the session a token opens. Any other token does nothing. */
  end(token: string): Promise<void>;
  /** The browsers a person is signed in on, most recently used first. `currentId` marks the one asking. */
  list(userId: string, currentId: string | null): Promise<BrowserSession[]>;
  /** Ends one of the person's sessions. False when it isn't theirs or doesn't exist. */
  revoke(userId: string, id: string): Promise<boolean>;
  /** Ends every session the person has but the one asking. Answers with how many ended. */
  revokeOthers(userId: string, currentId: string | null): Promise<number>;
  /** Ends every session a person has, on every browser. */
  endAll(userId: string): Promise<number>;
  /** Drops what has lapsed. */
  sweep(): Promise<void>;
}

const BROWSERS: ReadonlyArray<[RegExp, string]> = [[/Edg(e|A|iOS)?\//, "Edge"], [/OPR\/|Opera/, "Opera"], [/Firefox\/|FxiOS\//, "Firefox"], [/Chrome\/|CriOS\//, "Chrome"], [/Safari\//, "Safari"]];
const SYSTEMS: ReadonlyArray<[RegExp, string]> = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/CrOS/, "ChromeOS"], [/Windows/, "Windows"], [/Mac OS X|Macintosh/, "macOS"], [/Linux/, "Linux"]];

/**
 * What to call a browser in its person's list, from what it says of itself: its name and its system, as
 * "Chrome on macOS". Nothing else of the header is read or kept. The order matters: most browsers also claim
 * to be Safari, and Edge and Opera to be Chrome.
 */
export function browserLabel(userAgent: string | null | undefined): string {
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent ?? ""))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent ?? ""))?.[1];
  return browser && system ? `${browser} on ${system}` : (browser ?? (system ? `A browser on ${system}` : "A browser"));
}

/**
 * Browser sessions for the web. The token is stored as an HMAC keyed with the session secret, so the store
 * alone signs nobody in and rotating SESSION_SECRET ends every session. A session slides: it lasts for as
 * long as it keeps being used, and ends after `IDLE_DAYS` without.
 */
export function browserSessions(store: BrowserSessionStore, secret: string, now: () => number = Date.now): BrowserSessions {
  const hash = (value: string) => createHmac("sha256", secret).update(value).digest("base64url");
  /** When a session ends if it isn't used again. */
  const endOf = (record: BrowserRecord) => {
    const idle = Date.parse(record.lastUsedAt) + IDLE_DAYS * DAY_MS;
    return record.operatorSource === "claim" ? Math.min(idle, Date.parse(record.createdAt) + VOUCHED_DAYS * DAY_MS) : idle;
  };
  const sweep = () => store.sweep({ idleSince: new Date(now() - IDLE_DAYS * DAY_MS).toISOString(), vouchedBefore: new Date(now() - VOUCHED_DAYS * DAY_MS).toISOString() });

  const session = (record: BrowserRecord): Session => ({
    id: record.id,
    userId: record.userId,
    name: record.name,
    email: record.email,
    role: record.role,
    ...(record.role === "operator" && record.operatorSource ? { operatorSource: record.operatorSource } : {}),
    authenticatedAt: record.authenticatedAt ? Math.floor(Date.parse(record.authenticatedAt) / 1000) : null,
    confirmedAt: record.confirmedAt ? Math.floor(Date.parse(record.confirmedAt) / 1000) : null,
    startedAt: Math.floor(Date.parse(record.createdAt) / 1000),
    builderKey: record.builderKey ? unseal<string>(record.builderKey, secret) : null,
    workspaceId: record.workspaceId,
    expiresAt: Math.floor(endOf(record) / 1000),
  });

  return {
    async start({ identity, operatorSource, authenticatedAt, builderKey, userAgent }) {
      // What has lapsed goes whenever someone signs in, so nothing has to run between requests for it.
      await sweep();
      const token = `${BROWSER_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
      const stamp = new Date(now()).toISOString();
      const record: BrowserRecord = {
        id: `web_${randomBytes(9).toString("base64url")}`,
        tokenHash: hash(token),
        userId: identity.userId,
        label: browserLabel(userAgent),
        name: identity.name,
        email: identity.email,
        role: identity.role,
        operatorSource: identity.role === "operator" ? (operatorSource ?? null) : null,
        builderKey: builderKey ? seal(builderKey, secret) : null,
        workspaceId: null,
        authenticatedAt: typeof authenticatedAt === "number" ? new Date(authenticatedAt * 1000).toISOString() : null,
        confirmedAt: null,
        createdAt: stamp,
        lastUsedAt: stamp,
      };
      await store.create(record);
      return { token, session: session(record) };
    },

    async find(token) {
      if (!token.startsWith(BROWSER_TOKEN_PREFIX)) return null;
      const record = await store.findByTokenHash(hash(token));
      if (!record || endOf(record) <= now()) return null;
      if (now() - Date.parse(record.lastUsedAt) < TOUCH_MS) return session(record);
      const lastUsedAt = new Date(now()).toISOString();
      await store.touch(record.id, lastUsedAt);
      return session({ ...record, lastUsedAt });
    },

    save: (changed) => store.change(changed.id, { role: changed.role, operatorSource: changed.role === "operator" ? (changed.operatorSource ?? null) : null, workspaceId: changed.workspaceId ?? null }),

    confirm: (id) => store.confirm(id, new Date(now()).toISOString()),

    async end(token) {
      if (!token.startsWith(BROWSER_TOKEN_PREFIX)) return;
      const record = await store.findByTokenHash(hash(token));
      if (record) await store.remove({ id: record.id });
    },

    async list(userId, currentId) {
      return (await store.listForUser(userId))
        .filter((entry) => endOf(entry) > now())
        .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))
        .map((entry) => ({ id: entry.id, name: entry.label, created_at: entry.createdAt, last_used_at: entry.lastUsedAt, current: entry.id === currentId }));
    },

    revoke: async (userId, id) => (await store.remove({ id, userId })) > 0,

    revokeOthers: (userId, currentId) => store.remove({ userId, exceptId: currentId }),

    endAll: (userId) => store.remove({ userId }),

    sweep,
  };
}
