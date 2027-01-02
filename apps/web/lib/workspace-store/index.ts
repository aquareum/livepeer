import "server-only";

import type { PaymentProvider, WorkspaceJobStore } from "@livepeer/api-client";
import { USUAL_PRICING, isMadeWorkspace, retailRate, runCustomerCostRound } from "@livepeer/api-client";

import { mockMode, sessionSecret } from "../auth/secret";
import { builderAccess, forgetBuilderKey, keptBuilderKey } from "../builder-keys";
import { storeOver } from "../data/database";
import { env } from "../env";
import { generationStore } from "../generations";
import { instance } from "../instance";
import { postgresWorkspaceJobs } from "./jobs";
import { postgresWorkspaces } from "./postgres";

const people = storeOver(postgresWorkspaces);
const jobs = storeOver(postgresWorkspaceJobs);

/**
 * Whether this instance's workspaces are real: kept in its database and paid from balances of their own. Off until
 * everything in docs/workspaces.md, section 11.6, is done. `WORKSPACES=1` turns it on for trying it.
 */
export const workspacesAreReal = (): boolean => !mockMode() && env("WORKSPACES") === "1";

export const keptWorkspaces = (): ReturnType<typeof postgresWorkspaces> => people(sessionSecret());

/** Who started each of a workspace's jobs. Null where there are no workspaces for real. */
export const workspaceJobs = (): WorkspaceJobStore | null => (workspacesAreReal() ? jobs() : null);

/**
 * A provider with this instance's own workspaces in it, and what each person used in them. The provider behind it has
 * accounts and no people, and knows a workspace only as another account. Unchanged where workspaces aren't real.
 */
export function withWorkspaces(provider: PaymentProvider): PaymentProvider {
  if (!workspacesAreReal()) return provider;
  const kept = keptWorkspaces();
  return {
    ...provider,
    features: { ...provider.features, workspaces: true },
    budgets: {
      ...provider.budgets,
      async topUpAllocation(accountId, amount, operationRef) {
        // Money can only be added to an account that is open, and opening this one may have failed before.
        const workspace = isMadeWorkspace(accountId) ? await kept.get(accountId) : null;
        if (workspace) await workspaceKey(accountId);
        return provider.budgets.topUpAllocation(accountId, amount, operationRef);
      },
    },
    identity: {
      ...provider.identity,
      async deleteUser(userId) {
        const gone = await kept.forget(userId);
        await jobs().forget(userId);
        // Their own is keyed as they are, and its key goes with the rest of theirs.
        for (const id of gone) if (id !== userId) await forgetBuilderKey(id);
        return gone;
      },
    },
    usage: { ...provider.usage, getUsageByMember: (id, pricing = USUAL_PRICING) => jobs().byMember(id, retailRate(pricing) * pricing.creditsPerUsd) },
    workspaces: {
      ...kept,
      async create(input) {
        const made = await kept.create(input);
        // Given its account now, so that money can be added to it. Where that fails, the first use of it tries again.
        await workspaceKey(made.id);
        return made;
      },
    },
  };
}

/**
 * The engine key a workspace's jobs run with. Its account starts with nothing, since only people are given something to
 * start with. Null when it can't be given one: the reason goes to the server's log, and nothing paid is sent.
 */
export async function workspaceKey(id: string): Promise<string | null> {
  const kept = await keptBuilderKey(id);
  if (kept) return kept;
  try {
    // The provider has one grant, and takes it from there whatever it is called.
    const access = await builderAccess({ newAccounts: { grantId: "", allowance: { amount: "0", currency: "USD" } }, label: "Workspace" });
    const result = await access?.keyFor({ id });
    if (result?.ok) return result.token;
    if (result) console.error(`[workspaces] no engine key for ${id} (${result.problem}): ${result.detail}`);
  } catch (error) {
    console.error(`[workspaces] no engine key for ${id}: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return null;
}

/** One round of asking the engine what workspaces' jobs have cost, with the reader token. */
export async function workspaceCostRound(): Promise<void> {
  const [store, generations] = [workspaceJobs(), generationStore()];
  const url = (await instance()).engine?.url ?? env("ENGINE_URL");
  const reader = env("ENGINE_READER_TOKEN");
  if (!store || !generations || !url || !reader) return;
  await runCustomerCostRound({ store, engine: { url, reader }, jobBehind: async (id) => (await generations.get(id))?.job_id, report: (message) => console.error(`[workspaces] ${message}`) });
}
