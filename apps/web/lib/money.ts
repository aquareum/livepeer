import { adminOpenToAll, modeOf, pricingOf, type InstanceConfig } from "@livepeer/config";
import type { MoneyShown } from "@livepeer/user-app";

/** How this instance shows money to the people who use it. */
export function moneyShown(config: InstanceConfig): MoneyShown {
  const { creditsPerUsd, inCredits } = pricingOf(config);
  return { ownerPays: modeOf(config) === "owner", inCredits, creditsPerUsd, usageInAdmin: adminOpenToAll(config) };
}
