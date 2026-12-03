import { readAllowance } from "../live/engine";
import { createPymthouseClient, type PymthouseClient, type PymthouseConfig, type RouterTokens } from "./pymthouse-client";
import { UnsupportedByProvider, type Allocation, type CreditPack, type Money, type PaymentProvider, type TopUpRange } from "./types";

/** What the instance sells through PymtHouse, from its config. Amounts in USD. */
export interface PymthouseCatalogue {
  packs: ReadonlyArray<{ priceUsd: number; popular?: boolean }>;
  /** Amounts of the person's own choosing, or null when only packs are sold. */
  topUp: { minUsd: number; maxUsd: number } | null;
  /** PymtHouse credits exactly what was paid, so a pack's credits are its price at this rate. */
  creditsPerUsd: number;
}

// PymtHouse takes whole cents from $1.00 to $10,000.00 for a top-up.
const PYMTHOUSE_MIN_USD = 1;
const PYMTHOUSE_MAX_USD = 10_000;
const usd = (value: number): Money => ({ amount: value.toFixed(2), currency: "USD" });
const ZERO = usd(0);
const money = (value: { amount: string; currency: string } | null): Money => value ?? ZERO;

/**
 * PymtHouse as the payment front door of an M4 clearinghouse (docs/pymthouse-payments.md). A person's money
 * lives in their allocation in the app owner's tenant, behind the router: PymtHouse allots it, and only the
 * person's router token reads or spends it. So:
 *
 * - A purchase is a Stripe Checkout (`redirect`). Once it is paid PymtHouse funds the allocation, and the credit
 *   shows up in it afterwards.
 * - An account's allocation is what the router's allowance read answers with that person's router token.
 * - Grants, operator top-ups and allotting are PymtHouse's, so this app does none of them.
 *
 * An account here is a person, named by their id at this app: PymtHouse's `external_user_id`. Users, plans and
 * usage are not served by PymtHouse's M4 bridge yet; `pending` answers for them in the shape PymtHouse is
 * expected to expose (the mock), as it does on every other instance. Workspaces are off: a workspace would be
 * a payer PymtHouse has never heard of.
 */
export function createPymthouseProvider(options: {
  /** The router: the work engine that serves the app owner's tenant. */
  router: { url: string };
  pymthouse: PymthouseConfig | PymthouseClient;
  tokens: RouterTokens;
  catalogue: PymthouseCatalogue;
  pending: PaymentProvider;
}): PaymentProvider {
  const { router, tokens, catalogue, pending } = options;
  const pymthouse = "createTopUpCheckout" in options.pymthouse ? options.pymthouse : createPymthouseClient(options.pymthouse);
  const unsupported = (operation: string) => async (): Promise<never> => {
    throw new UnsupportedByProvider("PymtHouse", operation);
  };

  const packs: CreditPack[] = catalogue.packs
    .map((pack) => ({
      id: `pck_usd${pack.priceUsd}`,
      credits: Math.round(pack.priceUsd * catalogue.creditsPerUsd),
      price: usd(pack.priceUsd),
      popular: pack.popular ?? false,
      active: true,
    }))
    .sort((a, b) => Number(a.price.amount) - Number(b.price.amount));
  const range: TopUpRange = catalogue.topUp
    ? { enabled: true, min: usd(Math.max(PYMTHOUSE_MIN_USD, catalogue.topUp.minUsd)), max: usd(Math.min(PYMTHOUSE_MAX_USD, catalogue.topUp.maxUsd)) }
    : { enabled: false, min: ZERO, max: ZERO };

  const allocationOf = async (accountId: string): Promise<Allocation | null> => {
    const allowance = await readAllowance({ url: router.url, token: await tokens.tokenFor(accountId) });
    if (!allowance) return null;
    return {
      id: allowance.allocation_id,
      // The owner's tenant funds it; PymtHouse doesn't name the grant to the app.
      grant_id: "",
      user_id: accountId,
      status: allowance.status === "revoked" ? "revoked" : allowance.status === "paused" ? "paused" : "active",
      granted: money(allowance.granted),
      spent: money(allowance.spent),
      available: money(allowance.available),
    };
  };

  return {
    id: "pymthouse",
    name: "PymtHouse",
    // No workspaces: PymtHouse pays into one person's allocation, and a workspace is only the mock's.
    features: { ...pending.features, grants: false, create_grants: false, fund_grants: false, credit_packs: packs.length > 0, custom_top_up: range.enabled, workspaces: false },

    identity: pending.identity,

    budgets: {
      listGrants: async () => [],
      createGrant: unsupported("grants made from this app (PymtHouse makes the app owner's)"),
      fundGrant: unsupported("grants funded from this app (PymtHouse funds the app owner's from payments)"),
      getAllocation: allocationOf,
      provisionAllocation: unsupported("allocations made from this app (PymtHouse allots each person)"),
      topUpAllocation: unsupported("operator top-ups (PymtHouse adds to an allocation once it is paid for)"),
      async purchase({ accountId, price, credit, returnTo }) {
        if (price.currency !== "USD" || credit.currency !== "USD") throw new UnsupportedByProvider("PymtHouse", `payments in ${price.currency}`);
        // PymtHouse credits what was paid. A pack that promised more would never be delivered (a cent is rounding).
        if (Number(credit.amount) - Number(price.amount) > 0.005) throw new Error(`PymtHouse credits what is paid: ${credit.amount} can't be sold for ${price.amount}.`);
        // PymtHouse names one purchase by its Stripe payment, so the operation reference isn't sent: a second
        // click makes a second checkout, and only a paid one adds credit.
        const checkout = await pymthouse.createTopUpCheckout({
          externalUserId: accountId,
          amountUsd: Number(price.amount).toFixed(2),
          successUrl: returnTo.success,
          cancelUrl: returnTo.cancel,
        });
        return { status: "redirect", url: checkout.checkoutUrl };
      },
    },

    plans: {
      ...pending.plans,
      async listCreditPacks() {
        return packs.map((pack) => ({ ...pack }));
      },
      createCreditPack: unsupported("credit packs set from the console (set payments.pymthouse.packs in the instance config)"),
      updateCreditPack: unsupported("credit packs set from the console (set payments.pymthouse.packs in the instance config)"),
      async getTopUpRange() {
        return { ...range };
      },
      updateTopUpRange: unsupported("a top-up range set from the console (set payments.pymthouse.topUp in the instance config)"),
    },

    usage: pending.usage,
    workspaces: pending.workspaces,
  };
}
