import "server-only";

import { OWNER_ID, onePersons } from "../auth/desktop";
import { paymentProvider } from "./client";

/** What a fund is opened with, since an engine won't open an empty one (`FIRST_LIMIT_USD` in packages/cli). */
const STARTED_WITH_USD = 0.01;

/**
 * On one person's own instance, all there is to spend is theirs, so nobody is asked how much of it they may have. Called once
 * there may be more, and as they come in, which also makes up for a time it failed. Named after what the fund has had in all,
 * so that each rise is given once.
 */
export async function giveAllToOwner(): Promise<void> {
  if (!onePersons()) return;
  try {
    const { budgets } = await paymentProvider();
    const [grant] = await budgets.listGrants();
    // Nobody has chosen an amount or sent anything yet.
    if (!grant || Number(grant.funded.amount) <= STARTED_WITH_USD) return;
    const free = Math.floor((Number(grant.funded.amount) - Number(grant.allocated.amount)) * 100 + 1e-6) / 100;
    if (free <= 0) return;
    const amount = { amount: free.toFixed(2), currency: "USD" as const };
    if (await budgets.getAllocation(OWNER_ID)) await budgets.topUpAllocation(OWNER_ID, amount, `owner-${grant.funded.amount}`);
    else await budgets.provisionAllocation({ userId: OWNER_ID, grantId: grant.id, amount });
  } catch (error) {
    console.error(`[funding] the owner can't spend all there is yet, and it will be tried again: ${error instanceof Error ? error.message : "unknown"}`);
  }
}
