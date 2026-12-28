import "server-only";

import { CardPaymentsError, createCards, creditCover, mockProvider, spendStanding, type PaymentProvider } from "@livepeer/api-client";
import { modeOf, type InstanceConfig } from "@livepeer/config";

import { mockMode } from "./auth/secret";
import { env } from "./env";
import { paymentProvider } from "./operator/client";
import { payingWallet } from "./operator/clearinghouse";

/** Whether a card payment service of the instance's own is named, so that it could sell. */
export const takesCustomersCards = (): boolean => Boolean(env("CUSTOMER_PAYMENTS_URL"));

/**
 * Where this instance's customers pay it by card: the card payment service with the instance's own Stripe account. It is
 * apart from CARD_PAYMENTS_URL, which is where the instance itself pays a clearinghouse somebody else runs. Null where
 * nothing is sold, or cards aren't set up. On sample data, naming any address shows Studio as it is there.
 */
export function cardSales(config: InstanceConfig): PaymentProvider["cards"] | null {
  const url = env("CUSTOMER_PAYMENTS_URL");
  if (!url || modeOf(config) !== "merchant") return null;
  if (mockMode()) return mockProvider().cards;
  // Selling credit gives some of the instance's funds away, which the reader token can't do.
  const token = env("ENGINE_ADMIN_TOKEN");
  if (!token) return null;
  const cards = createCards({ url, token });
  return {
    ...cards,
    async start(input) {
      // The service checks the engine's limit. Only this instance knows the wallet, which can hold less than that.
      if (input.customer && !(await walletCovers(Number(input.customer.adds.amount)))) throw new CardPaymentsError(409, "not_covered");
      return cards.start(input);
    },
  };
}

/** Whether the wallet that pays the network could cover this much more credit. One that can't be read isn't held against anyone. */
async function walletCovers(addsUsd: number): Promise<boolean> {
  const wallet = await payingWallet().catch(() => null);
  if (!wallet) return true;
  const grants = await (await paymentProvider(true)).budgets.listGrants();
  return creditCover(grants, spendStanding(grants, { walletUsd: wallet.usd }).left_usd).free_usd >= addsUsd;
}
