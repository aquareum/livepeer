import { adminOpenToAll, modeOf, pricingOf, type InstanceConfig } from "@livepeer/config";
import type { MoneyShown } from "@livepeer/user-app";

/** How this instance shows money to the people who use it. */
export function moneyShown(config: InstanceConfig): MoneyShown {
  return { ownerPays: modeOf(config) === "owner", creditsPerUsd: pricingOf(config).creditsPerUsd, usageInAdmin: adminOpenToAll(config) };
}
