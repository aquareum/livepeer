import "server-only";

import type { OperatorClient, SharedApiKey } from "@livepeer/api-client";
import type { SharedKeyRow } from "@livepeer/user-app";

import { ADMIN_PATHS } from "../admin-paths";
import { namesOf } from "./users";

/** Shared keys as the API page lists them: with who made each, and what it has spent of its budget. */
export async function sharedKeyRows(client: OperatorClient, keys: ReadonlyArray<SharedApiKey>): Promise<SharedKeyRow[]> {
  const makers = await namesOf(client, keys.flatMap(({ made_by: by }) => (by ? [by] : [])));
  const notices = (await client.listKeyNotices()).data;
  return Promise.all(
    keys.map(async ({ account_id: account, made_by: by, ...key }): Promise<SharedKeyRow> => {
      const budget = await client.provider.budgets.getAllocation(account).catch(() => null);
      return {
        ...key,
        created_by: (by && makers.get(by)) ?? null,
        budget: budget && { spent: Number(budget.spent.amount), granted: Number(budget.granted.amount) },
        notices: notices[key.id] ?? null,
        jobs: `${ADMIN_PATHS.jobs}?q=${encodeURIComponent(account)}`,
      };
    }),
  );
}
