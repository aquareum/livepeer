import { ApiKeyRefused, MAX_API_KEY_LABEL, checkedBounds, sharedAccountId, type ApiKeys, type BoundsChange, type SharedApiKey } from "./api-keys";
import type { BuilderAccessProblem, BuilderAccessResult } from "./builder-access";
import { EngineError } from "./live/engine";
import type { Money, PaymentProvider } from "./provider/types";

/**
 * Keys that belong to the instance and to no person (`docs/api-keys.md`): a backend's, or anything else left
 * running. Each has an account of its own on the engine with a budget of its own, so what it ran and spent is
 * told apart from everyone else's, and it goes on working whatever becomes of whoever made it.
 *
 * To the engine an account is an id and nothing more, so this asks nothing of it that a person's account doesn't.
 */
export interface SharedKeys {
  /** Newest first, the revoked ones with them. */
  list(): Promise<SharedApiKey[]>;
  /** Opens the account with its budget, out of the instance's funding, and makes the key. Refuses with `ApiKeyRefused`, having changed nothing. */
  create(input: { label: string; budget: Money; madeBy: string } & BoundsChange): Promise<SharedApiKey & { secret: string }>;
  /** Changes when a key ends and what it may run. Its account and budget are untouched. Null when there is no such key at work. */
  change(id: string, change: BoundsChange): Promise<SharedApiKey | null>;
  /** Replaces a key with a new one on the same account and budget. With `keepOld` the old one works for another day. */
  replace(id: string, keepOld: boolean): Promise<(SharedApiKey & { secret: string }) | null>;
  /** Revokes a key for good and gives what is left of its budget back to the funding. Null when there is no such key. */
  revoke(id: string): Promise<SharedApiKey | null>;
}

export interface SharedKeysOptions {
  keys: Pick<ApiKeys, "createShared" | "listShared" | "revokeShared" | "changeShared" | "replaceShared">;
  budgets: Pick<PaymentProvider["budgets"], "closeAllocation">;
  access: {
    /** Opens an account with this budget and gives it an engine key, as signing in does for a person. */
    open(accountId: string, budget: Money): Promise<BuilderAccessResult | { ok: true }>;
    /** Revokes the account's engine key and forgets it. */
    forget(accountId: string): Promise<void>;
  };
}

const REFUSED: Record<BuilderAccessProblem, string> = {
  admin_refused: "The engine refused this instance's admin token, so no key was made. System says what to check.",
  no_grant: "There is no funding to give this key a budget from. Nothing was made.",
  grant_refused: "There isn't that much funding left to give out. Nothing was made.",
  allocation_inactive: "The engine wouldn't open an account for this key. Nothing was made.",
  unavailable: "The engine didn't answer, so no key was made. Try again in a moment.",
};

export function createSharedKeys({ keys, budgets, access }: SharedKeysOptions): SharedKeys {
  /** Ends an account: its engine key, and then what is left of its budget. The key itself is already gone, so neither failing is a reason to say it isn't. */
  const close = async (accountId: string): Promise<void> => {
    await access.forget(accountId).catch(() => undefined);
    await budgets.closeAllocation(accountId).catch((error: unknown) => {
      // No such account: it was never opened.
      if (error instanceof EngineError && error.status === 404) return;
      console.error(`[shared-keys] the budget of ${accountId} wasn't given back: ${error instanceof Error ? error.message : "unknown error"}`);
    });
  };

  return {
    list: () => keys.listShared(),

    async create({ label, budget, madeBy, ...asked }) {
      // Checked before any money moves.
      if (label.trim() === "" || label.trim().length > MAX_API_KEY_LABEL) throw new ApiKeyRefused("label", `Give the key a name of up to ${MAX_API_KEY_LABEL} characters.`);
      if (!(Number(budget.amount) > 0)) throw new ApiKeyRefused("budget", "The budget has to be more than nothing.");
      const bounds = checkedBounds(asked);
      const accountId = sharedAccountId();
      const opened = await access.open(accountId, budget);
      if (!opened.ok) {
        // It may have got as far as the budget.
        await close(accountId);
        throw new ApiKeyRefused("account", REFUSED[opened.problem]);
      }
      try {
        return await keys.createShared({ accountId, label, madeBy, ...bounds });
      } catch (error) {
        await close(accountId);
        throw error;
      }
    },

    change: (id, change) => keys.changeShared(id, change),
    replace: (id, keepOld) => keys.replaceShared(id, keepOld),

    async revoke(id) {
      const { key, now } = await keys.revokeShared(id);
      if (key && now) await close(key.account_id);
      return key;
    },
  };
}
