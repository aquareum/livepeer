import "server-only";

import { createBatteriesProvider, createBuilderAccess, isSharedAccount, type BuilderAccess, type BuilderKeyStore, type NewAccounts } from "@livepeer/api-client";

import { mockMode, sessionSecret } from "../auth/secret";
import { storeOver } from "../data/database";
import { env, isDev } from "../env";
import { instance } from "../instance";
import { settingsStore } from "../operator/settings-store";
import { postgresBuilderKeyStore } from "./postgres";

const store = storeOver(postgresBuilderKeyStore);

/** Where engine keys are kept, sealed. Null in mock-only mode, which has none. */
export const builderKeyStore = (): BuilderKeyStore | null => (mockMode() ? null : store(sessionSecret()));

/**
 * What a new person's builder account starts with: what the console's Funding page last set, or failing that
 * what the config the instance was deployed with says. Null when neither does.
 */
export async function newAccounts(): Promise<NewAccounts | null> {
  const saved = await settingsStore().readNewAccounts();
  if (saved) return saved;
  const deployed = (await instance()).payments?.newAccounts;
  return deployed ? { grantId: deployed.grantId, allowance: { amount: deployed.allowanceUsd, currency: "USD" } } : null;
}

/**
 * How this instance gives people their engine keys, or null where it can't: in mock-only mode, with no
 * engine, or with a provider it can't open a budget at (only Clearinghouse Batteries is live today). `start` is
 * for an account that isn't a person's, which starts with something else.
 */
export async function builderAccess(start?: { newAccounts: NewAccounts | null; label: string }): Promise<BuilderAccess | null> {
  const config = await instance();
  const url = config.engine?.url ?? env("ENGINE_URL");
  if (mockMode() || !url || config.payments?.provider !== "batteries") return null;
  const reader = env("ENGINE_READER_TOKEN");
  const admin = env("ENGINE_ADMIN_TOKEN");
  const engine = { url, ...(reader ? { reader } : {}), ...(admin ? { admin } : {}) };
  return createBuilderAccess({
    engine,
    budgets: createBatteriesProvider(engine).budgets,
    store: store(sessionSecret()),
    ...(start ?? { newAccounts: await newAccounts() }),
  });
}

/** Forgets the key of someone whose account is being deleted: revoked on the engine where it can be, and gone from here. */
export async function forgetBuilderKey(userId: string): Promise<void> {
  const access = await builderAccess().catch(() => null);
  if (access) await access.forget({ id: userId });
  else await store(sessionSecret()).delete(userId);
}

/**
 * The key already kept for someone, for following the jobs they started while they are away. Never makes
 * one. In development the one fixed builder's stands in for everyone's, as it does at sign-in, and not for a
 * shared key's: that was given a budget and a key of its own when it was made.
 */
export async function keptBuilderKey(userId: string): Promise<string | null> {
  const shortcut = isDev && !isSharedAccount(userId) ? env("BUILDER_API_KEY") : undefined;
  return shortcut ?? (await store(sessionSecret()).get(userId))?.token ?? null;
}

/** How long someone who couldn't be given a key is left before the engine is asked again. */
const ASK_AGAIN_MS = 30_000;
const asked = new Map<string, { at: number; key: Promise<string | null> }>();

/**
 * The engine key of someone already signed in, whose session began before the instance could give them one:
 * whoever set it up is signed in before they choose what new people start with. The key kept for them, or
 * one made now, so nobody has to sign out and in. Pages ask for it together, and share one answer.
 */
export async function lateBuilderKey(userId: string): Promise<string | null> {
  if (mockMode()) return null;
  const kept = await keptBuilderKey(userId);
  // A shared key was given a budget and a key of its own when it was made, and never starts from the people's.
  if (kept || isSharedAccount(userId)) return kept;
  const before = asked.get(userId);
  if (before && Date.now() - before.at < ASK_AGAIN_MS) return before.key;
  for (const [id, { at }] of asked) if (Date.now() - at >= ASK_AGAIN_MS) asked.delete(id);
  const key = builderKeyFor({ userId });
  asked.set(userId, { at: Date.now(), key });
  return key;
}

/** Asks again at once for whoever had no key: what new people start with has just been chosen. */
export const newAccountsChosen = (): void => asked.clear();

/**
 * The engine key a person's session carries, made for them the first time they sign in. Null when the
 * instance can't give one; the reason goes to the server's log, where the operator can read it, and the
 * console's System page says the same. Signing in never fails over this.
 */
export async function builderKeyFor(person: { userId: string }): Promise<string | null> {
  // Development shortcut: everyone is one fixed builder. Never in a production build.
  const shortcut = isDev ? env("BUILDER_API_KEY") : undefined;
  if (shortcut) return shortcut;
  try {
    const access = await builderAccess();
    if (!access) return null;
    const result = await access.keyFor({ id: person.userId });
    if (result.ok) return result.token;
    console.error(`[auth] no engine key for this sign-in (${result.problem}): ${result.detail}`);
    return null;
  } catch (error) {
    console.error(`[auth] no engine key for this sign-in: ${error instanceof Error ? error.message : "unknown error"}`);
    return null;
  }
}
