import "server-only";

import { runCustomerCostRound, type CustomerJobStore } from "@livepeer/api-client";

import { mockMode } from "../auth/secret";
import { storeOver } from "../data/database";
import { env } from "../env";
import { generationStore } from "../generations";
import { instance } from "../instance";
import { postgresCustomerJobs } from "./postgres";

const store = storeOver(postgresCustomerJobs);

/** Where the instance keeps who shared keys' jobs were for. Null in mock-only mode, where they are the mock's. */
export const customerJobStore = (): CustomerJobStore | null => (mockMode() ? null : store());

/** One round of asking the engine what shared keys' jobs have cost, with the reader token. With none waiting it is one small read. */
export async function customerCostRound(): Promise<void> {
  const [jobs, generations] = [customerJobStore(), generationStore()];
  const url = (await instance()).engine?.url ?? env("ENGINE_URL");
  const reader = env("ENGINE_READER_TOKEN");
  if (!jobs || !generations || !url || !reader) return;
  await runCustomerCostRound({
    store: jobs,
    engine: { url, reader },
    jobBehind: async (id) => (await generations.get(id))?.job_id,
    report: (message) => console.error(`[customer-costs] ${message}`),
  });
}
