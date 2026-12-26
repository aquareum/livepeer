import "server-only";

import { createBatteriesProvider, runGenerationRound, type GenerationRound } from "@livepeer/api-client";
import { sharedKeyLimits } from "@livepeer/config";

import { keptBuilderKey } from "../builder-keys";
import { env } from "../env";
import { instance } from "../instance";
import { media } from "../media";
import { generationStore } from "./index";

/**
 * One round of following what people have asked for with the app closed, and giving back what a failure
 * cost. Reads costs with the reader token, and adds to an allocation with the admin token. Null on an
 * instance that makes nothing real.
 */
export async function generationRound(): Promise<GenerationRound | null> {
  const config = await instance();
  const url = config.engine?.url ?? env("ENGINE_URL");
  const store = generationStore();
  if (!store || !url) return null;
  const reader = env("ENGINE_READER_TOKEN");
  const admin = env("ENGINE_ADMIN_TOKEN");
  // A provider that can't be told to add to an allocation gives nothing back.
  const budgets = admin && config.payments?.provider === "batteries" ? createBatteriesProvider({ url, admin, ...(reader ? { reader } : {}) }).budgets : null;
  return runGenerationRound({
    store,
    media: media(),
    engineUrl: url,
    keyOf: keptBuilderKey,
    reader,
    topUp: budgets?.topUpAllocation,
    sharedGiveBacksADay: sharedKeyLimits(config).giveBacksPerDay,
    report: (message) => console.error(`[generations] ${message}`),
  });
}
