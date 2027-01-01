import "server-only";

import { createHmac } from "node:crypto";

import { createApiKeys, createBatteriesProvider, isSharedAccount, mockSharedKeys, noteStoredFirstCall, storedKeySpending, type ApiKeys, type FirstCall, type Spending } from "@livepeer/api-client";

import { mockMode, sessionSecret } from "../auth/secret";
import { peopleDirectory } from "../auth/people";
import { storeOver } from "../data/database";
import { env } from "../env";
import { instance } from "../instance";
import { postgresApiKeyStore } from "./postgres";
import { postgresKeyRulesStore } from "./rules";

const store = storeOver(postgresApiKeyStore);
const rules = storeOver(postgresKeyRulesStore);

/** How many requests one key of a person, or one agent, may make in a minute. A shared key has its own limit (`sharedKeyLimits`). */
export const API_KEY_REQUESTS_PER_MINUTE = 120;

/**
 * The API keys people make on the Developers page (`docs/api-keys.md`), kept in the instance's database.
 * Null in mock-only mode, where keys are the mock's and nothing made up goes into the database.
 *
 * A key is found by an HMAC keyed with SESSION_SECRET, as a phone's session is: the table alone opens
 * nothing, and changing the secret ends every key.
 */
export function apiKeys(): ApiKeys | null {
  if (mockMode()) return null;
  const secret = sessionSecret();
  return createApiKeys({ store: store(), rules: rules(), hash: (token) => createHmac("sha256", secret).update(token).digest("base64url") });
}

/** What people's keys make, counted against their limits. */
export const keySpending = (): Spending => apiKeys()?.spending ?? storedKeySpending();

/** Notes what a new key was used for, for whoever made it to see. */
export async function noteFirstCall(id: string, call: FirstCall): Promise<void> {
  const keys = apiKeys();
  if (keys) return keys.noteFirstCall(id, call);
  noteStoredFirstCall(id, call);
  await mockSharedKeys().noteFirstCall(id, call);
}

/**
 * Whether a person is suspended right now, as far as the instance can tell: their allocation at the engine
 * is paused or revoked. Asked when they make a key, so one made then waits with their others. False when it
 * can't be asked, and the engine still refuses a suspended person's paid work.
 */
export async function suspended(userId: string): Promise<boolean> {
  const config = await instance();
  const url = config.engine?.url ?? env("ENGINE_URL");
  const reader = env("ENGINE_READER_TOKEN");
  if (mockMode() || !url || !reader || config.payments?.provider !== "batteries") return false;
  try {
    const allocation = await createBatteriesProvider({ url, reader }).budgets.getAllocation(userId);
    return allocation !== null && allocation.status !== "active";
  } catch {
    return false;
  }
}

/** A person was suspended (`held`) or resumed: their keys stop, or work again. */
export async function holdApiKeys(userId: string, held: boolean): Promise<void> {
  const keys = apiKeys();
  if (keys) await (held ? keys.hold(userId) : keys.release(userId));
}

/** Forgets every key of someone whose account is being deleted. */
export async function forgetApiKeys(userId: string): Promise<void> {
  await apiKeys()?.forget(userId);
}

const counts = new Map<string, { minute: number; count: number }>();

/**
 * Counts a request against a key's limit for this minute. False once it is over. Counted in this process's
 * memory: a limit that keeps one script from crowding everyone out, not a ledger.
 */
export function allowApiKey(keyId: string, limit: number = API_KEY_REQUESTS_PER_MINUTE, now: number = Date.now()): boolean {
  const minute = Math.floor(now / 60_000);
  if (counts.size > 5000) for (const [id, entry] of counts) if (entry.minute !== minute) counts.delete(id);
  const entry = counts.get(keyId);
  if (!entry || entry.minute !== minute) {
    counts.set(keyId, { minute, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

const NAME_MS = 5 * 60_000;
const names = new Map<string, { name: string; until: number }>();

/**
 * The name of the person behind a key, read from sign-in and held in memory for a few minutes. Never
 * written down. Empty when sign-in can't be asked, and for a shared key, which has nobody behind it: a key works
 * without a name.
 */
export async function nameBehindKey(userId: string, now: number = Date.now()): Promise<string> {
  if (isSharedAccount(userId)) return "";
  const held = names.get(userId);
  if (held && held.until > now) return held.name;
  let name = "";
  try {
    name = (await (await peopleDirectory())?.get(userId))?.name ?? "";
  } catch {
    // Sign-in didn't answer, or doesn't let the instance read people.
  }
  if (names.size > 5000) names.clear();
  names.set(userId, { name, until: now + NAME_MS });
  return name;
}
