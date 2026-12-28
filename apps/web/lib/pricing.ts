import "server-only";

import { modeOf, pricingOf, type InstanceConfig } from "@livepeer/config";
import type { MarkupRule } from "@livepeer/api-client";

import { mockMode } from "./auth/secret";

/**
 * The rule this instance prices by. On the network the engine takes only the network's price from a person's balance, so
 * an instance that sells keeps its markup back when credits are bought, and it is the same for every model.
 */
export function pricingFor(config: InstanceConfig): MarkupRule {
  const rule = pricingOf(config);
  return modeOf(config) === "merchant" && !mockMode() ? { ...rule, perApp: {}, keptBack: true } : rule;
}
