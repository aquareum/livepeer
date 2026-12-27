import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import type { ConnectedAgent } from "@livepeer/api-client";

import { seal, unseal } from "../auth/seal";
import type { Audience } from "./audience";
import type { AgentRecord, AgentStore, LimitChange, Reserved } from "./store";

/** Access tokens start with this, so one is never mistaken for a key and a leaked one is recognisable. */
export const AGENT_TOKEN_PREFIX = "aqg_";
const REFRESH_PREFIX = "aqr_";
const CODE_PREFIX = "aqc_";

export const ACCESS_SECONDS = 60 * 60;
const CODE_MS = 5 * 60_000;
/** A connection ends after this long without use. */
export const AGENT_IDLE_DAYS = 90;
/**
 * A refresh token works for this long after it was replaced: an answer can be lost on its way, and one agent can
 * run twice on a computer. After that, using it means someone has a copy, and the connection ends.
 */
const REUSE_MS = 60_000;
const TOUCH_MS = 60 * 60_000;
const DAY_MS = 86_400_000;

export interface AgentTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/** Asked to use a connection for the address it wasn't approved for. Nothing about it changes. */
export class WrongAudience extends Error {
  constructor() {
    super("This sign-in was approved for this instance's other address.");
    this.name = "WrongAudience";
  }
}

/** A refusal in the words of OAuth. The agent asks its person to sign in again. */
export class GrantRefused extends Error {
  readonly code = "invalid_grant";
  constructor(message: string) {
    super(message);
    this.name = "GrantRefused";
  }
}

export interface AgentConnections {
  /** A person said yes. Answers with the code their agent trades for its tokens. */
  approve(input: { userId: string; clientId: string; name: string; redirectUri: string; codeChallenge: string; held: boolean; limitCredits: number | null; dailyLimitCredits: number | null; audience: Audience; trusted?: { appId: string; person: { name: string; email: string | null }; browserSessionId: string; workspaceId: string | null } }): Promise<string>;
  /** Trades a code for tokens, once. Replaces what the same registration of the agent had before. */
  /** `audience` is what the request named, or null when it named nothing. It has to be what the person approved. */
  redeem(input: { code: string; verifier: string; clientId: string; redirectUri: string; audience: Audience | null }): Promise<AgentTokens>;
  refresh(input: { refreshToken: string; clientId: string | null; audience: Audience | null }): Promise<AgentTokens>;
  /** Whose agent an access token belongs to, while it is still connected. Marks it used. */
  find(accessToken: string): Promise<Pick<AgentRecord, "id" | "userId" | "limitCredits" | "dailyLimitCredits" | "audience" | "person" | "browserSessionId" | "workspaceId"> & { held: boolean } | null>;
  /**
   * An agent disconnects itself, by either of its tokens. Any other token does nothing. Answers with the browser session
   * its person signed in from, when it was an owner's own app: signing out of that is signing out of the instance too.
   */
  end(token: string): Promise<{ userId: string; browserSessionId: string } | null>;
  /** Points a trusted app at a workspace, or at the person's own account with null. */
  setWorkspace(id: string, workspaceId: string | null): Promise<boolean>;
  /** Someone signed in again in the same browser, which replaced its session. */
  moveBrowser(from: string, to: string): Promise<void>;
  list(userId: string): Promise<ConnectedAgent[]>;
  revoke(userId: string, id: string): Promise<boolean>;
  /** The most an agent may spend in a month and in a day, in credits. Null when the person has no such agent. */
  setLimit(userId: string, id: string, change: LimitChange): Promise<ConnectedAgent | null>;
  /** What an agent makes, counted against its limits (`lib/agents/spending.ts`). */
  spending: {
    reserve(id: string, ref: string, credits: number): Promise<Reserved>;
    count(id: string, ref: string, generationId: string, credits: number): Promise<void>;
    counted(id: string, ref: string): Promise<boolean>;
    release(id: string, ref: string): Promise<void>;
    settle(id: string, generationId: string, credits: number): Promise<void>;
    thisMonth(id: string): Promise<number>;
    today(id: string): Promise<number>;
  };
  hold(userId: string, held: boolean): Promise<void>;
  endAll(userId: string): Promise<number>;
}

interface Access {
  t: "agent-access";
  c: string;
  e: number;
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * The agents people connect by signing in. Everything an agent holds is found by a hash keyed with the session
 * secret, or sealed with it, so a copy of the store opens nothing and rotating SESSION_SECRET ends every connection.
 */
export function agentConnections(store: AgentStore, secret: string, now: () => number = Date.now): AgentConnections {
  const hash = (value: string) => createHmac("sha256", secret).update(value).digest("base64url");
  const iso = (ms: number) => new Date(ms).toISOString();
  const token = (prefix: string) => `${prefix}${randomBytes(32).toString("base64url")}`;
  const tokens = (id: string, refreshToken: string): AgentTokens => {
    const access: Access = { t: "agent-access", c: id, e: Math.floor(now() / 1000) + ACCESS_SECONDS };
    return { accessToken: `${AGENT_TOKEN_PREFIX}${seal(access, secret)}`, refreshToken, expiresIn: ACCESS_SECONDS };
  };
  const opened = (accessToken: string): Access | null => {
    if (!accessToken.startsWith(AGENT_TOKEN_PREFIX)) return null;
    const access = unseal<Access>(accessToken.slice(AGENT_TOKEN_PREFIX.length), secret);
    return access?.t === "agent-access" ? access : null;
  };
  const idle = (lastUsedAt: string) => Date.parse(lastUsedAt) + AGENT_IDLE_DAYS * DAY_MS <= now();

  const month = () => {
    const today = new Date(now());
    return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)).toISOString();
  };
  const day = () => iso(Math.floor(now() / DAY_MS) * DAY_MS);
  const list = async (userId: string): Promise<ConnectedAgent[]> => {
    const records = (await store.listForUser(userId)).filter((record) => !idle(record.lastUsedAt)).sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt));
    const ids = records.map(({ id }) => id);
    const [spent, today] = await Promise.all([store.spentSince(ids, month()), store.spentSince(ids, day())]);
    return records.map((record) => ({ id: record.id, name: record.name, created_at: record.createdAt, last_used_at: record.lastUsedAt, limit_credits: record.limitCredits, daily_limit_credits: record.dailyLimitCredits, spent_credits: spent.get(record.id) ?? 0, spent_today_credits: today.get(record.id) ?? 0 }));
  };

  return {
    async approve({ userId, clientId, name, redirectUri, codeChallenge, held, limitCredits, dailyLimitCredits, audience, trusted }) {
      // What has lapsed goes whenever someone connects an agent, so nothing has to run between requests for it.
      await store.sweep({ idleSince: iso(now() - AGENT_IDLE_DAYS * DAY_MS), expiredBefore: iso(now()) });
      const code = token(CODE_PREFIX);
      const at = iso(now());
      await store.create({ id: `agc_${randomBytes(9).toString("base64url")}`, userId, clientHash: hash(clientId), name, redirectUri, codeHash: hash(code), codeChallenge, codeExpiresAt: iso(now() + CODE_MS), refreshHash: null, previousHash: null, rotatedAt: null, createdAt: at, lastUsedAt: at, heldAt: held ? at : null, limitCredits, dailyLimitCredits, audience, trustedAppId: trusted?.appId ?? null, person: trusted?.person ?? null, browserSessionId: trusted?.browserSessionId ?? null, workspaceId: trusted?.workspaceId ?? null });
      return code;
    },

    async redeem({ code, verifier, clientId, redirectUri, audience }) {
      const refused = new GrantRefused("That code isn't valid, has been used, or ran out. Sign in again.");
      const codeHash = hash(code);
      const record = code.startsWith(CODE_PREFIX) ? await store.findByCode(codeHash) : null;
      if (!record?.codeChallenge || !record.codeExpiresAt || Date.parse(record.codeExpiresAt) <= now()) throw refused;
      const challenge = createHash("sha256").update(verifier).digest("base64url");
      if (!same(record.clientHash, hash(clientId)) || record.redirectUri !== redirectUri || !same(record.codeChallenge, challenge)) throw refused;
      if (audience !== null && audience !== record.audience) throw new WrongAudience();
      const refreshToken = token(REFRESH_PREFIX);
      if (!(await store.redeem(record.id, { codeHash, refreshHash: hash(refreshToken), at: iso(now()) }))) throw refused;
      await store.remove({ userId: record.userId, clientHash: record.clientHash, browserSessionId: record.browserSessionId, exceptId: record.id });
      return tokens(record.id, refreshToken);
    },

    async refresh({ refreshToken, clientId, audience }) {
      const refused = new GrantRefused("This agent is no longer connected. Sign in again.");
      const from = hash(refreshToken);
      const record = refreshToken.startsWith(REFRESH_PREFIX) ? await store.findByRefresh(from) : null;
      if (!record?.refreshHash || idle(record.lastUsedAt) || (clientId !== null && !same(record.clientHash, hash(clientId)))) throw refused;
      if (audience !== null && audience !== record.audience) throw new WrongAudience();
      if (record.refreshHash !== from && now() - Date.parse(record.rotatedAt ?? record.createdAt) > REUSE_MS) {
        await store.remove({ id: record.id });
        throw refused;
      }
      const next = token(REFRESH_PREFIX);
      let current = record.refreshHash;
      // Two requests can arrive at once, and the second then replaces what the first just made.
      for (let tries = 0; tries < 3; tries += 1) {
        if (await store.rotate(record.id, { from: current, to: hash(next), at: iso(now()) })) return tokens(record.id, next);
        const latest = await store.find(record.id);
        if (!latest?.refreshHash) break;
        current = latest.refreshHash;
      }
      throw refused;
    },

    async find(accessToken) {
      const access = opened(accessToken);
      if (!access || access.e * 1000 <= now()) return null;
      const record = await store.find(access.c);
      if (!record?.refreshHash || idle(record.lastUsedAt)) return null;
      // From when any app could ask a person for their account. Only one the owner trusts can now.
      if (record.audience === "api" && record.trustedAppId === null) return null;
      if (now() - Date.parse(record.lastUsedAt) >= TOUCH_MS) await store.touch(record.id, iso(now()));
      return { id: record.id, userId: record.userId, held: record.heldAt !== null, limitCredits: record.limitCredits, dailyLimitCredits: record.dailyLimitCredits, audience: record.audience, person: record.person, browserSessionId: record.browserSessionId, workspaceId: record.workspaceId };
    },

    async end(value) {
      const id = opened(value)?.c;
      const record = id ? await store.find(id) : value.startsWith(REFRESH_PREFIX) ? await store.findByRefresh(hash(value)) : null;
      if (!record) return null;
      await store.remove({ id: record.id });
      return record.browserSessionId === null ? null : { userId: record.userId, browserSessionId: record.browserSessionId };
    },

    setWorkspace: (id, workspaceId) => store.setWorkspace(id, workspaceId),
    moveBrowser: (from, to) => store.moveBrowser(from, to),

    list,

    async setLimit(userId, id, change) {
      return (await store.setLimit({ id, userId, change })) ? ((await list(userId)).find((agent) => agent.id === id) ?? null) : null;
    },

    spending: {
      reserve: (id, ref, credits) => store.reserve({ id, ref, credits, month: month(), day: day(), at: iso(now()) }),
      count: (id, ref, generationId, credits) => store.count({ id, ref, generationId, credits, at: iso(now()) }),
      counted: (id, ref) => store.counted(id, ref),
      release: (id, ref) => store.release(id, ref),
      settle: (id, generationId, credits) => store.settle(id, generationId, credits),
      thisMonth: async (id) => (await store.spentSince([id], month())).get(id) ?? 0,
      today: async (id) => (await store.spentSince([id], day())).get(id) ?? 0,
    },

    revoke: async (userId, id) => (await store.remove({ id, userId })) > 0,
    hold: (userId, held) => store.setHeld(userId, held ? iso(now()) : null),
    endAll: (userId) => store.remove({ userId }),
  };
}
