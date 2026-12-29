import { MAX_SPENDING_LIMIT, memorySpendingStore, spendingOver, type LimitChange, type Spending, type SpendingLimits, type SpendingStore } from "./spending";
import type { ApiKey, CreatedApiKey } from "./types";

/**
 * API keys people make on the Developers page, as an instance on the network keeps them
 * (`docs/api-keys.md`). A key is the instance's own credential: it names a person and opens the instance's
 * API and nothing else. The engine never sees it. What a key runs is paid for with the engine key the
 * instance already keeps for that person.
 *
 * The key itself exists in the clear once, in the answer to `create`. The store holds its hash.
 */

/** Keys start with this, so one is never mistaken for an engine key (`lpk_`) and a leaked one is recognisable. */
export const API_KEY_PREFIX = "lpi_";
/** How many keys a person may have at work at once. */
export const MAX_ACTIVE_API_KEYS = 20;
export const MAX_API_KEY_LABEL = 60;
/** A revoked key stays on its owner's list for this long, so they can see what happened to it. */
export const REVOKED_SHOWN_DAYS = 30;
/** Last-used times are written at most this often, so most requests write nothing. */
const TOUCH_MS = 60 * 60 * 1000;
/** How much of a key is kept to show: the prefix and four characters. */
const SHOWN = API_KEY_PREFIX.length + 4;

export interface ApiKeyRecord extends SpendingLimits {
  id: string;
  userId: string;
  /** Null: the person's own account. */
  workspaceId: string | null;
  label: string;
  prefix: string;
  tokenHash: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  revokedBy: "owner" | "operator" | null;
  /** Set while the person is suspended. */
  heldAt: string | null;
  /** The person who made a shared key, whose `userId` is an account of its own. Null for anyone's own key, and once that person is gone. */
  madeBy: string | null;
}

/**
 * What the account of a shared key is called, where a person's is their id at sign-in. The engine takes any id.
 * Everything that has to tell the two apart asks `isSharedAccount`.
 */
export const SHARED_ACCOUNT_PREFIX = "shared-key-";
export const isSharedAccount = (accountId: string): boolean => accountId.startsWith(SHARED_ACCOUNT_PREFIX);
/** The account the console's chat pays for its answers from. It has a budget as a shared key's does, and no key anyone can hold. */
export const CONSOLE_CHAT_ACCOUNT = `${SHARED_ACCOUNT_PREFIX}console-chat`;
export const sharedAccountId = (): string => `${SHARED_ACCOUNT_PREFIX}${crypto.randomUUID().replaceAll("-", "")}`;

export interface ApiKeyStore extends SpendingStore {
  insert(record: ApiKeyRecord): Promise<void>;
  findByHash(tokenHash: string): Promise<ApiKeyRecord | null>;
  /** A person's own keys, newest first. */
  listForUser(userId: string): Promise<ApiKeyRecord[]>;
  /** Everyone's own keys, newest first. A shared key is nobody's, and is on `listShared`. */
  listAll(limit: number): Promise<ApiKeyRecord[]>;
  /** The instance's shared keys, newest first. */
  listShared(limit: number): Promise<ApiKeyRecord[]>;
  /** How many of a person's keys are not revoked. */
  countActive(userId: string): Promise<number>;
  /** Writes when a key was used, unless it already says a time after `unlessSince`. */
  touch(id: string, at: string, unlessSince: string): Promise<void>;
  /**
   * Revokes a key that is not revoked yet and answers with it as it now stands; one already revoked is
   * answered as it is. With `userId`, only that person's key. Null when there is no such key.
   */
  revoke(id: string, input: { at: string; by: "owner" | "operator"; userId?: string }): Promise<ApiKeyRecord | null>;
  /** A person's own key that isn't revoked. Null when there is no such key. */
  setLimit(input: { id: string; userId: string; change: LimitChange }): Promise<ApiKeyRecord | null>;
  /** Holds every key of a person that isn't revoked (`at`), or releases them (null). Answers with how many. */
  setHeld(userId: string, at: string | null): Promise<number>;
  /** Forgets a person: their own keys go, and the shared ones they made stay and no longer say who made them. */
  deleteUser(userId: string): Promise<number>;
}

/** A key as the operator's console lists it: whose it is, by their id. */
export interface PersonApiKey extends ApiKey {
  user_id: string;
}

/** A key that belongs to the instance: the account it runs in, and the id of whoever made it, if they are still here. */
export interface SharedApiKey extends ApiKey {
  account_id: string;
  made_by: string | null;
}

export type ApiKeyRefusal = "too_many" | "label" | "limit" | "budget" | "account" | "address";

export class ApiKeyRefused extends Error {
  readonly code: ApiKeyRefusal;
  constructor(code: ApiKeyRefusal, message: string) {
    super(message);
    this.name = "ApiKeyRefused";
    this.code = code;
  }
}

export interface ApiKeys {
  /** Makes a key for a person. `held` makes it for someone who is suspended: it works once they are resumed. */
  create(input: { userId: string; label: string; held?: boolean } & LimitChange): Promise<CreatedApiKey>;
  /**
   * The key a bearer token is, and whose. Null for a token that is no key of this instance, or a revoked
   * one. A held key is answered with `status: "suspended"` and must be refused. Marks a working key used.
   */
  verify(token: string): Promise<PersonApiKey | null>;
  /** A person's keys for their own page: the ones at work, and those revoked in the last 30 days. */
  list(userId: string): Promise<ApiKey[]>;
  /** A person revokes their own key. Null when it isn't theirs or doesn't exist. */
  revoke(userId: string, id: string): Promise<ApiKey | null>;
  /** A person changes what their own key may spend. Null when it isn't theirs, is revoked or doesn't exist. */
  setLimit(userId: string, id: string, change: LimitChange): Promise<ApiKey | null>;
  /** What people's keys make, counted against their limits. */
  spending: Spending;
  /** Everyone's keys, for the operator's console. */
  listAll(): Promise<PersonApiKey[]>;
  /** An operator revokes anyone's key. */
  revokeAsOperator(id: string): Promise<PersonApiKey | null>;
  /** Makes a key for an account that is no person's (`shared-keys.ts`). */
  createShared(input: { accountId: string; label: string; madeBy: string }): Promise<SharedApiKey & { secret: string }>;
  listShared(): Promise<SharedApiKey[]>;
  /** Revokes a shared key. `now` is whether this is what revoked it, and not something before. */
  revokeShared(id: string): Promise<{ key: SharedApiKey | null; now: boolean }>;
  /** A person was suspended: their keys stop until `release`. */
  hold(userId: string): Promise<number>;
  release(userId: string): Promise<number>;
  /** An account is being deleted: every key of theirs goes. */
  forget(userId: string): Promise<number>;
}

export interface ApiKeysOptions {
  store: ApiKeyStore;
  /**
   * Turns a key into what the store finds it by. The instance passes an HMAC keyed with its own secret, so
   * this package holds none and a copy of the store opens nothing.
   */
  hash: (token: string) => string | Promise<string>;
  now?: () => number;
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** 32 random bytes as 43 URL-safe characters. */
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let out = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const [a, b, c] = [bytes[index] ?? 0, bytes[index + 1], bytes[index + 2]];
    out += ALPHABET[a >> 2];
    out += ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)];
    if (b !== undefined) out += ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)];
    if (c !== undefined) out += ALPHABET[c & 63];
  }
  return out;
}

const statusOf = (record: ApiKeyRecord): ApiKey["status"] => (record.revokedAt ? "revoked" : record.heldAt ? "suspended" : "active");

type Spent = Awaited<ReturnType<Spending["of"]>>;
const NOTHING_SPENT: Spent = () => ({ spent_credits: 0, spent_today_credits: 0 });

const listed = (record: ApiKeyRecord, spent: Spent): ApiKey => ({
  id: record.id,
  label: record.label,
  prefix: record.prefix,
  created_at: record.createdAt,
  last_used_at: record.lastUsedAt,
  status: statusOf(record),
  revoked_by: record.revokedBy,
  // A personal key. In a workspace this will be the member who made it.
  created_by: null,
  spending: isSharedAccount(record.userId) ? null : { limit_credits: record.limitCredits, daily_limit_credits: record.dailyLimitCredits, ...spent(record.id) },
});

const ofInstance = (record: ApiKeyRecord): SharedApiKey => ({ ...listed(record, NOTHING_SPENT), account_id: record.userId, made_by: record.madeBy });
const ofPerson = (record: ApiKeyRecord, spent: Spent): PersonApiKey => ({ ...listed(record, spent), user_id: record.userId });

function checkLimits({ limitCredits = null, dailyLimitCredits = null }: LimitChange): void {
  for (const credits of [limitCredits, dailyLimitCredits]) {
    if (credits !== null && !(Number.isInteger(credits) && credits >= 1 && credits <= MAX_SPENDING_LIMIT)) throw new ApiKeyRefused("limit", "That spending limit isn’t an amount.");
  }
}

export function createApiKeys({ store, hash, now = Date.now }: ApiKeysOptions): ApiKeys {
  const iso = (ms: number) => new Date(ms).toISOString();
  const nameOf = (label: string): string => {
    const name = label.trim();
    if (name === "" || name.length > MAX_API_KEY_LABEL) throw new ApiKeyRefused("label", `Give the key a name of up to ${MAX_API_KEY_LABEL} characters.`);
    return name;
  };
  const spending = spendingOver(store, now);
  const spentBy = (records: ReadonlyArray<ApiKeyRecord>) => spending.of(records.map(({ id }) => id));
  /** Makes a key and keeps what it is found by. The key itself is in the answer and nowhere else. */
  const keep = async (of: Pick<ApiKeyRecord, "userId" | "label" | "madeBy"> & LimitChange, held: boolean): Promise<{ record: ApiKeyRecord; secret: string }> => {
    const secret = `${API_KEY_PREFIX}${randomToken()}`;
    const at = iso(now());
    const record: ApiKeyRecord = {
      limitCredits: null,
      dailyLimitCredits: null,
      ...of,
      id: `key_${crypto.randomUUID().replaceAll("-", "")}`,
      workspaceId: null,
      prefix: secret.slice(0, SHOWN),
      tokenHash: await hash(secret),
      createdAt: at,
      lastUsedAt: null,
      revokedAt: null,
      revokedBy: null,
      heldAt: held ? at : null,
    };
    await store.insert(record);
    return { record, secret };
  };

  return {
    async create({ userId, label, held = false, ...limits }) {
      const name = nameOf(label);
      checkLimits(limits);
      if ((await store.countActive(userId)) >= MAX_ACTIVE_API_KEYS) {
        throw new ApiKeyRefused("too_many", `You have ${MAX_ACTIVE_API_KEYS} keys, which is the most an account can have. Revoke one you no longer use to make another.`);
      }
      const { record, secret } = await keep({ userId, label: name, madeBy: null, ...limits }, held);
      return { ...listed(record, NOTHING_SPENT), secret };
    },

    async createShared({ accountId, label, madeBy }) {
      if (!isSharedAccount(accountId)) throw new Error("A shared key needs an account of its own.");
      const { record, secret } = await keep({ userId: accountId, label: nameOf(label), madeBy }, false);
      return { ...ofInstance(record), secret };
    },

    async listShared() {
      return (await store.listShared(500)).map(ofInstance);
    },

    async revokeShared(id) {
      const found = (await store.listShared(500)).find((record) => record.id === id);
      if (!found || found.revokedAt) return { key: found ? ofInstance(found) : null, now: false };
      const record = await store.revoke(id, { at: iso(now()), by: "operator", userId: found.userId });
      return { key: record ? ofInstance(record) : null, now: record !== null };
    },

    async verify(token) {
      // Anything else is not a key of this instance, and isn't worth a read.
      if (!token.startsWith(API_KEY_PREFIX) || token.length > 200) return null;
      const record = await store.findByHash(await hash(token));
      if (!record || record.revokedAt) return null;
      // What it has spent is read only where it is needed, and not on every request.
      if (record.heldAt) return ofPerson(record, NOTHING_SPENT);
      const at = now();
      if (!record.lastUsedAt || Date.parse(record.lastUsedAt) + TOUCH_MS <= at) {
        await store.touch(record.id, iso(at), iso(at - TOUCH_MS));
        return ofPerson({ ...record, lastUsedAt: iso(at) }, NOTHING_SPENT);
      }
      return ofPerson(record, NOTHING_SPENT);
    },

    async list(userId) {
      const since = now() - REVOKED_SHOWN_DAYS * 86_400_000;
      const records = (await store.listForUser(userId)).filter((record) => !record.revokedAt || Date.parse(record.revokedAt) > since);
      const spent = await spentBy(records);
      return records.map((record) => listed(record, spent));
    },

    async revoke(userId, id) {
      const record = await store.revoke(id, { at: iso(now()), by: "owner", userId });
      return record ? listed(record, await spentBy([record])) : null;
    },

    async setLimit(userId, id, change) {
      checkLimits(change);
      const record = await store.setLimit({ id, userId, change });
      return record ? listed(record, await spentBy([record])) : null;
    },

    spending,

    async listAll() {
      const records = await store.listAll(500);
      const spent = await spentBy(records);
      return records.map((record) => ofPerson(record, spent));
    },

    async revokeAsOperator(id) {
      const record = await store.revoke(id, { at: iso(now()), by: "operator" });
      return record ? ofPerson(record, await spentBy([record])) : null;
    },

    hold: (userId) => store.setHeld(userId, iso(now())),
    release: (userId) => store.setHeld(userId, null),
    forget: (userId) => store.deleteUser(userId),
  };
}

/** Keeps keys in memory, starting from `kept`: tests and sample data. An instance keeps them in its database. */
export function memoryApiKeyStore(kept: ReadonlyArray<ApiKeyRecord> = []): ApiKeyStore {
  const rows = new Map<string, ApiKeyRecord>(kept.map((record) => [record.id, { ...record }]));
  const newestFirst = (a: ApiKeyRecord, b: ApiKeyRecord) => b.createdAt.localeCompare(a.createdAt);
  return {
    ...memorySpendingStore((id) => rows.get(id) ?? null),
    async setLimit({ id, userId, change }) {
      const row = rows.get(id);
      if (!row || row.userId !== userId || row.revokedAt) return null;
      Object.assign(row, change);
      return { ...row };
    },
    async insert(record) {
      rows.set(record.id, { ...record });
    },
    async findByHash(tokenHash) {
      const found = [...rows.values()].find((row) => row.tokenHash === tokenHash);
      return found ? { ...found } : null;
    },
    async listForUser(userId) {
      return [...rows.values()].filter((row) => row.userId === userId && row.workspaceId === null).sort(newestFirst).map((row) => ({ ...row }));
    },
    async listAll(limit) {
      return [...rows.values()].filter((row) => !isSharedAccount(row.userId)).sort(newestFirst).slice(0, limit).map((row) => ({ ...row }));
    },
    async listShared(limit) {
      return [...rows.values()].filter((row) => isSharedAccount(row.userId)).sort(newestFirst).slice(0, limit).map((row) => ({ ...row }));
    },
    async countActive(userId) {
      return [...rows.values()].filter((row) => row.userId === userId && !row.revokedAt).length;
    },
    async touch(id, at, unlessSince) {
      const row = rows.get(id);
      if (row && (!row.lastUsedAt || row.lastUsedAt <= unlessSince)) row.lastUsedAt = at;
    },
    async revoke(id, { at, by, userId }) {
      const row = rows.get(id);
      if (!row || (userId !== undefined && row.userId !== userId)) return null;
      if (!row.revokedAt) Object.assign(row, { revokedAt: at, revokedBy: by });
      return { ...row };
    },
    async setHeld(userId, at) {
      const mine = [...rows.values()].filter((row) => row.userId === userId && !row.revokedAt);
      for (const row of mine) row.heldAt = at;
      return mine.length;
    },
    async deleteUser(userId) {
      for (const row of rows.values()) if (row.madeBy === userId) row.madeBy = null;
      const mine = [...rows.values()].filter((row) => row.userId === userId);
      for (const row of mine) rows.delete(row.id);
      return mine.length;
    },
  };
}
