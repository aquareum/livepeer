import { listJobsLive, readAllowance, readCostProjections, readCostSummary, type ClassFees, type CostSummaryLive, type JobCost } from "../live/engine";
import { createPymthouseClient, type PymthouseClient, type PymthouseConfig, type RouterTokens } from "./pymthouse-client";
import { UnsupportedByProvider, type Allocation, type CreditPack, type Money, type PaymentProvider, type TopUpRange, type UsageEntry, type UsageSummary } from "./types";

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
/** Wholesale amounts are fractions of a cent: kept to six places, as the engine prices them. */
const usd6 = (value: number): Money => ({ amount: value.toFixed(6), currency: "USD" });
const money = (value: { amount: string; currency: string } | null): Money => value ?? ZERO;

/** The cost classes the allocation was charged for: everything but `pending`, which can still grow. */
const CHARGED = ["delivered", "failed_after_payment", "uncertain"] as const;
const usdOf = (fees: Partial<Record<string, ClassFees>>): number => CHARGED.reduce((sum, name) => sum + Number(fees[name]?.fee_usd ?? 0), 0);

/** What one job cost the person, and how that cost stands. */
function usageStatus(cost: JobCost | undefined): UsageEntry["status"] {
  if (!cost || cost.status === "none" || cost.status === "pending") return "pending";
  const billable = Number(cost.billable?.fee_usd ?? 0);
  const fees = Number(cost.fees.fee_usd ?? 0);
  return fees > 0 && billable === 0 ? "failed_after_payment" : "delivered";
}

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

  const asPerson = async (accountId: string) => ({ url: router.url, token: await tokens.tokenFor(accountId) });
  // The allocation is debited at wholesale, and the balance is shown at the instance's rate without a markup,
  // so usage is shown the same way: a job's credits are what it took from the balance.
  const creditsOf = (usd: number): number => Math.max(0, Math.ceil(usd * catalogue.creditsPerUsd - 1e-9));

  const allocationOf = async (accountId: string): Promise<Allocation | null> => {
    const allowance = await readAllowance(await asPerson(accountId));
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
    // PymtHouse keeps no plans, allowances or users for an M4 app yet (its subscriptions and balances are
    // OpenMeter's), so none are shown rather than the mock's sample ones.
    features: { ...pending.features, users: false, grants: false, create_grants: false, fund_grants: false, plans: false, allowances: false, invoices: false, credit_packs: packs.length > 0, custom_top_up: range.enabled, payment_methods: true, workspaces: false },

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

    // Cards are kept on the app's Stripe account for the person, by PymtHouse; a top-up still pays on Checkout.
    paymentMethods: {
      async list(accountId) {
        return (await pymthouse.listPaymentMethods(accountId)).map((card) => ({
          id: card.id,
          brand: card.brand,
          last4: card.last4,
          exp_month: card.expMonth,
          exp_year: card.expYear,
          is_default: card.isDefault,
        }));
      },
      async add(accountId, returnTo) {
        return { url: (await pymthouse.createPaymentMethodCheckout({ externalUserId: accountId, successUrl: returnTo.success, cancelUrl: returnTo.cancel })).checkoutUrl };
      },
      async setDefault(accountId, id) {
        await pymthouse.setDefaultPaymentMethod(accountId, id);
      },
      async remove(accountId, id) {
        await pymthouse.removePaymentMethod(accountId, id);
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

    // A person's usage is their jobs at the router, read with their own token: the router ran them and knows
    // what each one took from their allocation.
    usage: {
      async listUsage({ userId, limit = 25 }) {
        if (!userId) return [];
        const engine = await asPerson(userId);
        const [jobs, costs] = await Promise.all([listJobsLive(engine, limit), readCostProjections(engine, limit)]);
        const costOf = new Map(costs.map((cost) => [cost.job_id, cost]));
        return jobs.map((job): UsageEntry => {
          const cost = costOf.get(job.id);
          const usd = Number(cost?.fees.fee_usd ?? 0);
          return { id: job.id, user_id: userId, member_id: userId, key_id: null, app: job.app, wholesale: usd6(usd), credits: creditsOf(usd), status: usageStatus(cost), created_at: job.created_at };
        });
      },
      async getUsageSummary({ userId }) {
        if (!userId) return { credits: 0, wholesale: ZERO, jobs: 0, by_app: [] };
        const summary: CostSummaryLive = await readCostSummary(await asPerson(userId));
        const usd = usdOf(summary.by_class);
        const byApp: UsageSummary["by_app"] = Object.entries(summary.by_app)
          // The summary counts an app's costed attempts, not its jobs: the same number but for a job that failed over.
          .map(([app, fees]) => ({ app, credits: creditsOf(usdOf(fees)), jobs: CHARGED.reduce((sum, name) => sum + (fees[name]?.row_count ?? 0), 0) }))
          .sort((a, b) => b.credits - a.credits);
        return { credits: creditsOf(usd), wholesale: usd6(usd), jobs: summary.jobs_with_cost, by_app: byApp };
      },
      // Workspaces are off: every account is one person.
      async getUsageByMember() {
        return [];
      },
    },
    workspaces: pending.workspaces,
  };
}
