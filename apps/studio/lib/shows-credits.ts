import type { InstanceDescription } from "@livepeer/api-client/types";

/** Whether a gateway shows its customers credits. One of an earlier version doesn't say: it did wherever its owner didn't pay. */
export const showsCredits = (amountsIn: InstanceDescription["amounts_in"], paymentsMode: InstanceDescription["payments_mode"]): boolean => (amountsIn ? amountsIn === "credits" : paymentsMode !== "owner");
