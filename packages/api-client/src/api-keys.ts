import { modelOf } from "@livepeer/config/session-apps";

import { NO_KEY_RULES, checkedRules, heldTo, latestEnd, memoryKeyRulesStore, refuseLooser, rulesFor, type KeyRules, type KeyRulesStore, type SavedKeyRules } from "./key-rules";
import { MAX_SPENDING_LIMIT, memorySpendingStore, spendingOver, type LimitChange, type Spending, type SpendingLimits, type SpendingStore } from "./spending";
import { SHARED_ACCOUNT_PREFIX, isSharedAccount } from "./shared-account";
import type { ApiKey, CreatedApiKey, FirstCall } from "./types";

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
/** How long a replaced key goes on working when whoever replaced it needs time to swap it. */
export const KEY_OVERLAP_MS = 24 * 60 * 60 * 1000;
/** How long after a key is made what it is first used for is noted. Its maker is there to see it, and after that it is a key like any other. */
const FIRST_CALL_MS = 24 * 60 * 60 * 1000;
/** The most of a refusal's words that are kept. */
export const MAX_REFUSED_WORDS = 400;

/** Whether what is known of a key's first call is worth changing for this one. What a key made stays, and a call that made nothing only comes first. */
export const tellsMore = (call: FirstCall, known: FirstCall | null): boolean =>
  known === null || (call.app !== null && (known.app === null || known.refused !== null) && !(known.app === call.app && known.refused === call.refused));

/** Whether what a key is used for is still noted. */
export const isNew = ({ created_at }: Pick<ApiKey, "created_at">, now: number = Date.now()): boolean => Date.parse(created_at) + FIRST_CALL_MS > now;

/** The most models a key's list may name. More than that is every model. */
export const MAX_KEY_MODELS = 200;

/** What a key is held to besides money. */
export interface KeyBounds {
  /** When it stops by itself. Null: it doesn't. */
  expiresAt: string | null;
  /** The only models it may run, by their names before any size. Null: every model on offer. */
  models: string[] | null;
}

/** What someone changes of them. What is left out stays as it is, and null takes it away. */
export type BoundsChange = { [Bound in keyof KeyBounds]?: KeyBounds[Bound] | undefined };
export type KeyChange = LimitChange & BoundsChange;

/** Whether a key with this list may run an app. A model on it covers every size it is sold in. */
export const keyMayRun = (models: ReadonlyArray<string> | null, app: string): boolean => models === null || models.includes(modelOf(app));

export interface ApiKeyRecord extends SpendingLimits, KeyBounds {
  id: string;
  userId: string;
  /**
   * The workspace it spends from. A key made in one of the team's own is still its person's. In anyone else's, `userId` is
   * the workspace too: the key is the workspace's, with nobody behind it. Null: a person's own account, or a shared key.
   */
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
  /** The person who made a shared key or a workspace's, whose `userId` is an account and not a person. Null for anyone's own key, and once that person is gone. */
  madeBy: string | null;
  /** The key this one replaced, by its hash, and until when it still works. */
  previousHash: string | null;
  previousUntil: string | null;
  /** When it was last replaced. Null for a key that never was. */
  replacedAt: string | null;
  firstCall: FirstCall | null;
}

/** The account the console's chat pays for its answers from. It has a budget as a shared key's does, and no key anyone can hold. */
export const CONSOLE_CHAT_ACCOUNT = `${SHARED_ACCOUNT_PREFIX}console-chat`;
export const sharedAccountId = (): string => `${SHARED_ACCOUNT_PREFIX}${crypto.randomUUID().replaceAll("-", "")}`;

export interface ApiKeyStore extends SpendingStore {
  insert(record: ApiKeyRecord): Promise<void>;
  /** The key with this hash, or the one that replaced it. Whether a replaced one still works is `previousUntil`'s to say. */
  findByHash(tokenHash: string): Promise<ApiKeyRecord | null>;
  /** A person's own keys, in every workspace, newest first. */
  listForUser(userId: string): Promise<ApiKeyRecord[]>;
  /** Everyone's own keys and workspaces', newest first. A shared key is nobody's, and is on `listShared`. */
  listAll(limit: number): Promise<ApiKeyRecord[]>;
  /** The instance's shared keys, newest first. */
  listShared(limit: number): Promise<ApiKeyRecord[]>;
  /** One shared key, however many were made since. A person's own key is not one. */
  findShared(id: string): Promise<ApiKeyRecord | null>;
  /** How many of a person's keys are not revoked. */
  countActive(userId: string): Promise<number>;
  /** Writes when a key was used, unless it already says a time after `unlessSince`. */
  touch(id: string, at: string, unlessSince: string): Promise<void>;
  /** Keeps what a key was first used for, unless what is there says more (`tellsMore`). */
  noteFirstCall(id: string, call: FirstCall): Promise<void>;
  /**
   * Revokes a key that is not revoked yet and answers with it as it now stands; one already revoked is
   * answered as it is. With `userId`, only that person's key. Null when there is no such key.
   */
  revoke(id: string, input: { at: string; by: "owner" | "operator"; userId?: string }): Promise<ApiKeyRecord | null>;
  /** A person's own key that isn't revoked. Null when there is no such key. */
  change(input: { id: string; userId: string; change: LimitChange & Partial<KeyBounds> }): Promise<ApiKeyRecord | null>;
  /** Puts a new key in the place of the one that is there, which works until `until`, or no longer when that is null. Null when there is no such key at work. */
  replace(input: { id: string; userId: string; prefix: string; tokenHash: string; until: string | null; at: string }): Promise<ApiKeyRecord | null>;
  /** Holds every key of a person that isn't revoked (`at`), or releases them (null). Answers with how many. */
  setHeld(userId: string, at: string | null): Promise<number>;
  /** Forgets a person: their own keys go, and the shared ones they made stay and no longer say who made them. */
  deleteUser(userId: string): Promise<number>;
}

/** A key as the operator's console lists it: whose it is, by their id. */
export interface PersonApiKey extends ApiKey {
  user_id: string;
  /** The workspace it spends from. Where `user_id` names it too, the key is the workspace's and nobody's. */
  workspace_id: string | null;
}

/** A key that belongs to the instance: the account it runs in, and the id of whoever made it, if they are still here. */
export interface SharedApiKey extends ApiKey {
  account_id: string;
  made_by: string | null;
}

export type ApiKeyRefusal = "too_many" | "label" | "limit" | "ends" | "models" | "budget" | "account" | "address";

export class ApiKeyRefused extends Error {
  readonly code: ApiKeyRefusal;
  constructor(code: ApiKeyRefusal, message: string) {
    super(message);
    this.name = "ApiKeyRefused";
    this.code = code;
  }
}

export interface ApiKeys {
  /**
   * Makes a key for a person, in the workspace they are in when they are in one. With the workspace's id as `userId` the key
   * is the workspace's own, and `madeBy` says who made it, which is then its `created_by`. Here and below, whose a key is and
   * where it spends from are asked for together. `held` makes it for someone who is suspended: it works once they
   * are resumed.
   */
  create(input: { userId: string; workspaceId?: string | null; madeBy?: string | null; label: string; held?: boolean } & KeyChange): Promise<CreatedApiKey>;
  /**
   * The key a bearer token is, and whose. Null for a token that is no key of this instance, or a revoked
   * one. A held key is answered with `status: "suspended"`, and one past its end date with `"expired"`: both must be refused. Marks a working key used.
   */
  verify(token: string): Promise<PersonApiKey | null>;
  /** Notes what a new key was used for. The caller asks `tellsMore` first, so that most requests write nothing. */
  noteFirstCall(id: string, call: FirstCall): Promise<void>;
  /** A person's keys for their own page: the ones at work, and those revoked in the last 30 days. */
  list(userId: string, workspaceId?: string | null): Promise<ApiKey[]>;
  /** A person revokes their own key. Null when it isn't theirs or doesn't exist. */
  revoke(userId: string, id: string, workspaceId?: string | null): Promise<ApiKey | null>;
  /** A person changes what their own key may spend, when it ends and what it may run. Null when it isn't theirs, is revoked or doesn't exist. */
  change(userId: string, id: string, change: KeyChange, workspaceId?: string | null): Promise<ApiKey | null>;
  /**
   * A person replaces their own key with a new one that has its name, limits and history. With `keepOld` the old one
   * works for another `KEY_OVERLAP_MS`, and without it stops now. Null as for `change`.
   */
  replace(userId: string, id: string, keepOld: boolean, workspaceId?: string | null): Promise<CreatedApiKey | null>;
  /** What everyone's own keys are held to, whatever their people chose. */
  rules(): Promise<KeyRules>;
  /** Changes that, for the keys there are and the ones to come. Refuses with `ApiKeyRefused`. */
  setRules(rules: KeyRules): Promise<KeyRules>;
  /** What people's keys make, counted against their limits. */
  spending: Spending;
  /** Everyone's keys, for the operator's console. */
  listAll(): Promise<PersonApiKey[]>;
  /** An operator revokes anyone's key. */
  revokeAsOperator(id: string): Promise<PersonApiKey | null>;
  /** Makes a key for an account that is no person's (`shared-keys.ts`). */
  createShared(input: { accountId: string; label: string; madeBy: string } & BoundsChange): Promise<SharedApiKey & { secret: string }>;
  listShared(): Promise<SharedApiKey[]>;
  /** Changes when a shared key ends and what it may run. Null when there is no such key at work. */
  changeShared(id: string, change: BoundsChange): Promise<SharedApiKey | null>;
  replaceShared(id: string, keepOld: boolean): Promise<(SharedApiKey & { secret: string }) | null>;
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
  /** Where what everyone's own keys are held to is kept. Left out: nothing is. */
  rules?: KeyRulesStore;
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

const past = (at: string | null, now: number): boolean => at !== null && Date.parse(at) <= now;
const statusOf = (record: ApiKeyRecord, now: number): ApiKey["status"] => (record.revokedAt ? "revoked" : past(record.expiresAt, now) ? "expired" : record.heldAt ? "suspended" : "active");

type Spent = Awaited<ReturnType<Spending["of"]>>;
const NOTHING_SPENT: Spent = () => ({ spent_credits: 0, spent_today_credits: 0 });

const outside = ({ maxDays, limitCredits, models }: SavedKeyRules): KeyRules => ({ maxDays, limitCredits, models });

/** A key as anyone is shown it: held to the rules, which every use of it goes by too. */
const listed = (kept: ApiKeyRecord, spent: Spent, now: number, all: SavedKeyRules): ApiKey => {
  const rules = rulesFor(kept.userId, all);
  const record = heldTo(kept, rules);
  return {
    id: record.id,
    label: record.label,
    prefix: record.prefix,
    created_at: record.createdAt,
    last_used_at: record.lastUsedAt,
    status: statusOf(record, now),
    revoked_by: record.revokedBy,
    // By id. Only a workspace's key has a maker who isn't the person looking.
    created_by: isSharedAccount(record.userId) ? null : record.madeBy,
    spending: isSharedAccount(record.userId) ? null : { limit_credits: record.limitCredits, daily_limit_credits: record.dailyLimitCredits, ...spent(record.id) },
    expires_at: record.expiresAt,
    models: record.models,
    replaced_until: record.revokedAt || past(record.previousUntil, now) ? null : record.previousUntil,
    ends_by: latestEnd(record, rules),
    first_call: record.firstCall,
  };
};

function checkLimits({ limitCredits = null, dailyLimitCredits = null }: LimitChange): void {
  for (const credits of [limitCredits, dailyLimitCredits]) {
    if (credits !== null && !(Number.isInteger(credits) && credits >= 1 && credits <= MAX_SPENDING_LIMIT)) throw new ApiKeyRefused("limit", "That spending limit isn’t an amount.");
  }
}

/** What was asked for, as it is kept. Refuses a date that has passed, and a list with nothing on it: that isn't every model. */
export function checkedBounds({ expiresAt, models }: BoundsChange, now: number = Date.now()): Partial<KeyBounds> {
  if (expiresAt && !(Date.parse(expiresAt) > now)) throw new ApiKeyRefused("ends", "Choose an end date that is still to come.");
  if (models && (!Array.isArray(models) || models.length === 0 || models.length > MAX_KEY_MODELS || models.some((model) => typeof model !== "string" || model === "" || model.length > 200))) throw new ApiKeyRefused("models", "Choose the models the key may use, or every model.");
  return {
    ...(expiresAt === undefined ? {} : { expiresAt: expiresAt && new Date(expiresAt).toISOString() }),
    ...(models === undefined ? {} : { models: models && [...new Set(models.map(modelOf))].sort() }),
  };
}

export function createApiKeys({ store, hash, rules: rulesStore = memoryKeyRulesStore(), now = Date.now }: ApiKeysOptions): ApiKeys {
  const iso = (ms: number) => new Date(ms).toISOString();
  const nameOf = (label: string): string => {
    const name = label.trim();
    if (name === "" || name.length > MAX_API_KEY_LABEL) throw new ApiKeyRefused("label", `Give the key a name of up to ${MAX_API_KEY_LABEL} characters.`);
    return name;
  };
  const spending = spendingOver(store, now, async () => (await rulesStore.read()).limitCredits);
  const spentBy = (records: ReadonlyArray<ApiKeyRecord>) => spending.of(records.map(({ id }) => id));
  const ofPerson = (record: ApiKeyRecord, spent: Spent, rules: SavedKeyRules): PersonApiKey => ({ ...listed(record, spent, now(), rules), user_id: record.userId, workspace_id: record.workspaceId });
  const ofInstance = (record: ApiKeyRecord): SharedApiKey => ({ ...listed(record, NOTHING_SPENT, now(), NO_KEY_RULES), account_id: record.userId, made_by: record.madeBy });
  /** A key nobody has seen yet, and what is kept of it. */
  const cut = async () => {
    const secret = `${API_KEY_PREFIX}${randomToken()}`;
    return { secret, prefix: secret.slice(0, SHOWN), tokenHash: await hash(secret) };
  };
  const replaced = async (id: string, userId: string, keepOld: boolean, workspaceId: string | null = null): Promise<{ record: ApiKeyRecord; secret: string } | null> => {
    const [records, all] = await Promise.all([store.listForUser(userId), rulesStore.read()]);
    const before = records.find((record) => record.id === id && record.workspaceId === workspaceId && !record.revokedAt);
    if (!before) return null;
    // A new secret for one its person ended would be refused the first time it is used. One that ran out of the days the rules give starts them again.
    if (past(before.expiresAt, now())) throw new ApiKeyRefused("ends", "That key has ended. Give it a later end date first, then replace it.");
    const { secret, ...kept } = await cut();
    // The old one is given no longer than it had.
    const latest = latestEnd(before, rulesFor(userId, all));
    const until = Math.min(now() + KEY_OVERLAP_MS, latest ? Date.parse(latest) : Infinity);
    const record = await store.replace({ id, userId, ...kept, at: iso(now()), until: keepOld && until > now() ? iso(until) : null });
    return record && { record, secret };
  };
  /** The account of a shared key, which is how the store knows whose it is. */
  const sharedAccount = async (id: string): Promise<string | null> => (await store.findShared(id))?.userId ?? null;
  /** Makes a key and keeps what it is found by. The key itself is in the answer and nowhere else. */
  const keep = async (of: Pick<ApiKeyRecord, "userId" | "workspaceId" | "label" | "madeBy"> & LimitChange & Partial<KeyBounds>, held: boolean): Promise<{ record: ApiKeyRecord; secret: string }> => {
    const { secret, ...kept } = await cut();
    const at = iso(now());
    const record: ApiKeyRecord = {
      limitCredits: null,
      dailyLimitCredits: null,
      expiresAt: null,
      models: null,
      ...of,
      ...kept,
      id: `key_${crypto.randomUUID().replaceAll("-", "")}`,
      createdAt: at,
      lastUsedAt: null,
      revokedAt: null,
      revokedBy: null,
      heldAt: held ? at : null,
      previousHash: null,
      previousUntil: null,
      replacedAt: null,
      firstCall: null,
    };
    await store.insert(record);
    return { record, secret };
  };

  /** A key of theirs, where they are. */
  const ownKey = async (userId: string, id: string, workspaceId: string | null) => (await store.listForUser(userId)).find((key) => key.id === id && key.workspaceId === workspaceId);

  return {
    async create({ userId, workspaceId = null, madeBy = null, label, held = false, expiresAt, models, ...limits }) {
      const name = nameOf(label);
      checkLimits(limits);
      const bounds = checkedBounds({ expiresAt, models }, now());
      const rules = await rulesStore.read();
      refuseLooser({ ...limits, ...bounds }, rules, latestEnd({ createdAt: iso(now()), replacedAt: null }, rules));
      if ((await store.countActive(userId)) >= MAX_ACTIVE_API_KEYS) {
        throw new ApiKeyRefused("too_many", `${userId === workspaceId ? "This workspace has" : "You have"} ${MAX_ACTIVE_API_KEYS} keys, which is the most an account can have. Revoke one you no longer use to make another.`);
      }
      const { record, secret } = await keep({ userId, workspaceId, label: name, madeBy, ...limits, ...bounds }, held);
      return { ...listed(record, NOTHING_SPENT, now(), rules), secret };
    },

    async createShared({ accountId, label, madeBy, ...bounds }) {
      if (!isSharedAccount(accountId)) throw new Error("A shared key needs an account of its own.");
      const { record, secret } = await keep({ userId: accountId, workspaceId: null, label: nameOf(label), madeBy, ...checkedBounds(bounds, now()) }, false);
      return { ...ofInstance(record), secret };
    },

    async changeShared(id, { expiresAt, models }) {
      const bounds = checkedBounds({ expiresAt, models }, now());
      const userId = await sharedAccount(id);
      const record = userId && (await store.change({ id, userId, change: bounds }));
      return record ? ofInstance(record) : null;
    },

    async replaceShared(id, keepOld) {
      const userId = await sharedAccount(id);
      const made = userId ? await replaced(id, userId, keepOld) : null;
      return made && { ...ofInstance(made.record), secret: made.secret };
    },

    async listShared() {
      return (await store.listShared(500)).map(ofInstance);
    },

    async revokeShared(id) {
      const found = await store.findShared(id);
      if (!found || found.revokedAt) return { key: found ? ofInstance(found) : null, now: false };
      const record = await store.revoke(id, { at: iso(now()), by: "operator", userId: found.userId });
      return { key: record ? ofInstance(record) : null, now: record !== null };
    },

    async verify(token) {
      // Anything else is not a key of this instance, and isn't worth a read.
      if (!token.startsWith(API_KEY_PREFIX) || token.length > 200) return null;
      const tokenHash = await hash(token);
      const [record, all] = await Promise.all([store.findByHash(tokenHash), rulesStore.read()]);
      if (!record || record.revokedAt) return null;
      const { expiresAt } = heldTo(record, rulesFor(record.userId, all));
      const at = now();
      // A key that was replaced, and has had the time it was given.
      if (record.tokenHash !== tokenHash && (record.previousUntil === null || past(record.previousUntil, at))) return null;
      // What it has spent is read only where it is needed, and not on every request.
      if (record.heldAt || past(expiresAt, at)) return ofPerson(record, NOTHING_SPENT, all);
      if (!record.lastUsedAt || Date.parse(record.lastUsedAt) + TOUCH_MS <= at) {
        await store.touch(record.id, iso(at), iso(at - TOUCH_MS));
        return ofPerson({ ...record, lastUsedAt: iso(at) }, NOTHING_SPENT, all);
      }
      return ofPerson(record, NOTHING_SPENT, all);
    },

    noteFirstCall: (id, call) => store.noteFirstCall(id, call),

    async list(userId, workspaceId = null) {
      const since = now() - REVOKED_SHOWN_DAYS * 86_400_000;
      const records = (await store.listForUser(userId)).filter((record) => record.workspaceId === workspaceId && (!record.revokedAt || Date.parse(record.revokedAt) > since));
      const [spent, rules] = await Promise.all([spentBy(records), rulesStore.read()]);
      return records.map((record) => listed(record, spent, now(), rules));
    },

    async revoke(userId, id, workspaceId = null) {
      if (!(await ownKey(userId, id, workspaceId))) return null;
      const record = await store.revoke(id, { at: iso(now()), by: "owner", userId });
      return record ? listed(record, await spentBy([record]), now(), await rulesStore.read()) : null;
    },

    async change(userId, id, { expiresAt, models, ...limits }, workspaceId = null) {
      checkLimits(limits);
      const change = { ...limits, ...checkedBounds({ expiresAt, models }, now()) };
      const rules = await rulesStore.read();
      const before = await ownKey(userId, id, workspaceId);
      refuseLooser(change, rules, before ? latestEnd(before, rules) : null);
      if (!before) return null;
      const record = await store.change({ id, userId, change });
      return record ? listed(record, await spentBy([record]), now(), rules) : null;
    },

    async replace(userId, id, keepOld, workspaceId = null) {
      const made = await replaced(id, userId, keepOld, workspaceId);
      return made && { ...listed(made.record, await spentBy([made.record]), now(), await rulesStore.read()), secret: made.secret };
    },

    rules: async () => outside(await rulesStore.read()),

    async setRules(asked) {
      const rules = checkedRules(asked, await rulesStore.read(), now());
      await rulesStore.write(rules);
      return outside(rules);
    },

    spending,

    async listAll() {
      const records = await store.listAll(500);
      const [spent, rules] = await Promise.all([spentBy(records), rulesStore.read()]);
      return records.map((record) => ofPerson(record, spent, rules));
    },

    async revokeAsOperator(id) {
      const record = await store.revoke(id, { at: iso(now()), by: "operator" });
      return record ? ofPerson(record, await spentBy([record]), await rulesStore.read()) : null;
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
    async change({ id, userId, change }) {
      const row = rows.get(id);
      if (!row || row.userId !== userId || row.revokedAt) return null;
      Object.assign(row, change);
      return { ...row };
    },
    async replace({ id, userId, prefix, tokenHash, until, at }) {
      const row = rows.get(id);
      if (!row || row.userId !== userId || row.revokedAt) return null;
      Object.assign(row, { previousHash: until && row.tokenHash, previousUntil: until, prefix, tokenHash, replacedAt: at });
      return { ...row };
    },
    async insert(record) {
      rows.set(record.id, { ...record });
    },
    async findByHash(tokenHash) {
      const found = [...rows.values()].find((row) => row.tokenHash === tokenHash || row.previousHash === tokenHash);
      return found ? { ...found } : null;
    },
    async listForUser(userId) {
      return [...rows.values()].filter((row) => row.userId === userId).sort(newestFirst).map((row) => ({ ...row }));
    },
    async listAll(limit) {
      return [...rows.values()].filter((row) => !isSharedAccount(row.userId)).sort(newestFirst).slice(0, limit).map((row) => ({ ...row }));
    },
    async listShared(limit) {
      return [...rows.values()].filter((row) => isSharedAccount(row.userId)).sort(newestFirst).slice(0, limit).map((row) => ({ ...row }));
    },
    async findShared(id) {
      const row = rows.get(id);
      return row && isSharedAccount(row.userId) ? { ...row } : null;
    },
    async countActive(userId) {
      return [...rows.values()].filter((row) => row.userId === userId && !row.revokedAt).length;
    },
    async touch(id, at, unlessSince) {
      const row = rows.get(id);
      if (row && (!row.lastUsedAt || row.lastUsedAt <= unlessSince)) row.lastUsedAt = at;
    },
    async noteFirstCall(id, call) {
      const row = rows.get(id);
      if (row && tellsMore(call, row.firstCall)) row.firstCall = call;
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
