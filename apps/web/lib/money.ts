import { adminOpenToAll, modeOf, pricingOf, type InstanceConfig } from "@livepeer/config";
import type { MoneyShown } from "@livepeer/user-app";

/** The same in one account: where the instance pays for it, its money is in dollars even if customers have credits. */
export const moneyIn = (paidBy: "instance" | "customer" | undefined, shown: MoneyShown): MoneyShown => (paidBy === "instance" ? { ...shown, ownerPays: true } : shown);

/** How this instance shows money to the people who use it. */
export function moneyShown(config: InstanceConfig): MoneyShown {
  return { ownerPays: modeOf(config) === "owner", creditsPerUsd: pricingOf(config).creditsPerUsd, usageInAdmin: adminOpenToAll(config) };
}
