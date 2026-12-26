import { EngineError } from "./live/engine";
import { write, type OperatorEngine } from "./operator/live";
import type { Money, PaymentProvider } from "./provider/types";

/**
 * A person's own engine key (lpk_…, kind actor), as the instance keeps it between sign-ins. The store seals
 * the token; nothing here ever logs it or hands it to a browser or a phone.
 */
export interface KeptBuilderKey {
  keyId: string;
  token: string;
}

export interface BuilderKeyStore {
  get(userId: string): Promise<KeptBuilderKey | null>;
  put(userId: string, key: KeptBuilderKey): Promise<void>;
  delete(userId: string): Promise<void>;
}

/** What a builder account starts with the first time its person signs in: an allowance out of one grant. */
export interface NewAccounts {
  grantId: string;
  allowance: Money;
}

/** Why a person couldn't be given a key. Each one is something the operator can fix, named in `detail`. */
export type BuilderAccessProblem =
  /** The admin token is missing or isn't an admin key. */
  | "admin_refused"
  /** The config names no grant for new accounts to start from. */
  | "no_grant"
  /** The engine refused the grant named: it doesn't exist, or hasn't enough left. */
  | "grant_refused"
  /** The person's allocation is paused or revoked. That is the operator's off switch, so no key is issued. */
  | "allocation_inactive"
  /** The engine or the provider behind it didn't answer. */
  | "unavailable";

export type BuilderAccessResult = { ok: true; token: string; issued: boolean } | { ok: false; problem: BuilderAccessProblem; detail: string };

export interface BuilderAccessOptions {
  /** `reader` reads the allocation; `admin` provisions it and issues the key. */
  engine: OperatorEngine;
  budgets: Pick<PaymentProvider["budgets"], "getAllocation" | "provisionAllocation" | "listGrants">;
  store: BuilderKeyStore;
  newAccounts: NewAccounts | null;
  /** What the engine lists the key as. */
  label?: string;
}

export interface BuilderAccess {
  /**
   * The person's key, making their builder account and the key the first time. Safe to call on every
   * sign-in: a kept key the engine still accepts is returned as it is.
   */
  keyFor(person: { id: string }): Promise<BuilderAccessResult>;
  /**
   * Forgets a person's key, for an account being deleted: the engine is asked to revoke it, and the kept
   * copy goes whether or not the engine answered. Their allocation is the provider's to close.
   */
  forget(person: { id: string }): Promise<void>;
  /** Whether someone signing in for the first time could be given a key right now. Changes nothing. */
  check(): Promise<{ ok: true; detail: string } | { ok: false; problem: BuilderAccessProblem; detail: string }>;
}

const DETAIL: Record<BuilderAccessProblem, string> = {
  admin_refused: "The engine refused ENGINE_ADMIN_TOKEN. It must be an admin key; a builder (actor) key is refused with 403.",
  no_grant: "No fund is chosen for new people, so they have no budget and can run nothing. Choose one on the console's Funding page, under New people.",
  grant_refused: "The engine refused the grant chosen for new accounts. Check on the console's Funding page that it exists and has enough left for the allowance.",
  allocation_inactive: "This person's allocation is paused or revoked.",
  unavailable: "The engine or its payment provider didn't answer.",
};

const refused = (problem: BuilderAccessProblem): { ok: false; problem: BuilderAccessProblem; detail: string } => ({ ok: false, problem, detail: DETAIL[problem] });

/** Which problem an engine refusal is, by where it happened. */
function problemOf(error: unknown, at: "allocation" | "key"): BuilderAccessProblem {
  if (!(error instanceof EngineError)) return "unavailable";
  if (error.status === 401 || error.status === 403) return "admin_refused";
  if (at === "allocation" && [400, 402, 404, 422].includes(error.status)) return "grant_refused";
  return "unavailable";
}

/** Whether the engine still accepts a key: true, false, or null when it couldn't be asked. */
async function accepted(engine: OperatorEngine, token: string): Promise<boolean | null> {
  try {
    const response = await fetch(new URL("/v1/jobs?limit=1", engine.url), { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (response.ok) return true;
    return response.status === 401 || response.status === 403 ? false : null;
  } catch {
    return null;
  }
}

/**
 * Gives each person who signs in their own builder account and key, with the admin token, so nobody has to
 * make one by hand. The provider's allocation is the person's budget; this adds no ledger of its own.
 */
export function createBuilderAccess(options: BuilderAccessOptions): BuilderAccess {
  const { engine, budgets, store, newAccounts, label = "Issued at sign-in" } = options;

  return {
    async keyFor({ id }) {
      const kept = await store.get(id);
      if (kept) {
        // A key the engine no longer knows (revoked, or the engine was rebuilt) is replaced below. One it
        // couldn't be asked about is kept: a slow engine mustn't cost anyone their key.
        if ((await accepted(engine, kept.token)) !== false) return { ok: true, token: kept.token, issued: false };
      }
      if (!engine.admin) return refused("admin_refused");

      let allocation;
      try {
        allocation = await budgets.getAllocation(id);
      } catch {
        return refused("unavailable");
      }
      if (!allocation) {
        if (!newAccounts) return refused("no_grant");
        try {
          await budgets.provisionAllocation({ userId: id, grantId: newAccounts.grantId, amount: newAccounts.allowance });
        } catch (error) {
          // 409: another sign-in of theirs made it a moment ago.
          if (!(error instanceof EngineError && error.status === 409)) return refused(problemOf(error, "allocation"));
        }
      } else if (allocation.status !== "active") {
        return refused("allocation_inactive");
      }

      try {
        const issued = await write.issueKey(engine, { actor_id: id, label, kind: "actor" });
        if (!issued.token) return refused("unavailable");
        await store.put(id, { keyId: issued.key.key_id, token: issued.token });
        return { ok: true, token: issued.token, issued: true };
      } catch (error) {
        return refused(problemOf(error, "key"));
      }
    },

    async forget({ id }) {
      const kept = await store.get(id);
      if (kept && engine.admin) await write.revokeKey(engine, kept.keyId).catch(() => undefined);
      await store.delete(id);
    },

    async check() {
      if (!engine.admin) return refused("admin_refused");
      if (!newAccounts) return refused("no_grant");
      try {
        const grant = (await budgets.listGrants()).find((entry) => entry.id === newAccounts.grantId);
        if (!grant) return refused("grant_refused");
        return { ok: true, detail: `each new person starts with ${newAccounts.allowance.amount} ${newAccounts.allowance.currency} from “${grant.label}”` };
      } catch (error) {
        return refused(problemOf(error, "key"));
      }
    },
  };
}

/** Keeps keys in memory: tests, and a process with no database. */
export function memoryBuilderKeys(): BuilderKeyStore {
  const keys = new Map<string, KeptBuilderKey>();
  return {
    get: async (userId) => keys.get(userId) ?? null,
    put: async (userId, key) => void keys.set(userId, key),
    delete: async (userId) => void keys.delete(userId),
  };
}
