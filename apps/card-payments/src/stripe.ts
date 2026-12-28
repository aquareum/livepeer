/** Everything this service asks of Stripe. The rest of it sees a checkout as below, and never Stripe's own objects. */
import Stripe from "stripe";

import type { Tenant } from "./engine";
import { decimalOfCents, decimalOfMicros, microsOfCents, microsOfDecimal } from "./money";
import type { PaidPayment, PaymentKey } from "./store";

/** Marks a payment as one that adds to a tenant's funds, so that nothing else sold on the same Stripe account can. */
const PURPOSE = "livepeer_grant_funding";
/** And one that adds to the credit of one of a tenant's customers. */
const CUSTOMER_PURPOSE = "livepeer_customer_credit";

interface CheckoutFacts {
  tenantId: string;
  /** The customer it is for, or null when the tenant pays for its own funds. */
  accountId: string | null;
  amountCents: number;
}
export type Checkout = CheckoutFacts & ({ state: "unpaid" | "expired" } | { state: "paid"; payment: PaidPayment });

/** A customer paying a tenant, and what they get for it, which is the tenant's to say. */
export interface Sale {
  accountId: string;
  addsUsdMicros: bigint;
  /** What Stripe's page and the receipt call it. */
  label: string;
}

export interface CheckoutInput {
  tenant: Tenant;
  amountCents: number;
  /** Where the payer is sent back to. `card_payment` is added to it, with the checkout's id, once they have paid. */
  returnUrl: URL;
  /** Names this one press of the button, so that a repeat gives the same page. */
  requestRef: string;
  sale?: Sale;
}

export interface Payments {
  open(input: CheckoutInput): Promise<{ id: string; url: string }>;
  /** Null when there is no such checkout, or it isn't one of this service's. */
  read(id: string): Promise<Checkout | null>;
  /** What a signed message from Stripe is about, or null for a message of another kind. Throws `BadSignature`. */
  messageIn(body: Buffer, signature: string): Message | null;
  /** The same of a message that came to an address only Stripe was given. */
  messageAt(body: Buffer): Message | null;
  /** Has Stripe send its messages to this address, with `key` in it where there is one, whether or not it already did. */
  listenAt(address: string, key: string | null): Promise<"made" | "updated" | "unchanged" | "missing">;
  /** The payment of ours that this is, or null when it isn't one. */
  paidWith(paymentIntentId: string): Promise<PaidPayment | null>;
  /** How much of a payment Stripe has given back to the payer, or holds for a dispute, as it stands now. */
  givenBack(payment: PaymentKey): Promise<bigint>;
}
/** Of a payment, only that something changed: how much has come back is always asked of Stripe. */
export type Message = { about: "checkout"; checkoutId: string } | { about: "reversal"; paymentIntentId: string };

export class BadSignature extends Error {}
export class StripeRefused extends Error {}

const PAID_EVENTS: ReadonlySet<string> = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);
/** Money going back to the payer, or a refund or dispute that didn't end that way. */
const REVERSAL_EVENTS: ReadonlySet<string> = new Set(["charge.refunded", "refund.failed", "charge.dispute.funds_withdrawn", "charge.dispute.funds_reinstated", "charge.dispute.closed"]);
/** A dispute in any other state has taken no money, or has given it back. */
const DISPUTED: ReadonlySet<string> = new Set(["needs_response", "under_review", "lost"]);
const MOST_PER_PAYMENT = 100;

const idOf = (value: string | { id: string } | null | undefined): string | undefined => (typeof value === "string" ? value : value?.id);

/** The return address with the checkout's id in it. Stripe fills in the braces, so they can't be encoded. */
export function returnAddress(returnUrl: URL): string {
  const url = new URL(returnUrl);
  url.searchParams.delete("card_payment");
  url.hash = "";
  return `${url.href}${url.search ? "&" : "?"}card_payment={CHECKOUT_SESSION_ID}`;
}

/** A Stripe checkout as this service sees it. Null for one it didn't make, or whose figures don't agree with what it asked for. */
export function checkoutOf(session: Stripe.Checkout.Session, livemode: boolean): Checkout | null {
  const { metadata, amount_total: amountCents } = session;
  const tenantId = metadata?.tenant_id;
  const sold = metadata?.purpose === CUSTOMER_PURPOSE;
  const accountId = sold ? (metadata?.account_id ?? "") : null;
  if ((!sold && metadata?.purpose !== PURPOSE) || accountId === "" || !tenantId || session.mode !== "payment" || session.livemode !== livemode) return null;
  if (session.currency !== "usd" || amountCents === null || metadata.amount_usd !== decimalOfCents(amountCents)) return null;
  const addsUsdMicros = sold ? microsOfDecimal(metadata.adds_usd) : microsOfCents(amountCents);
  if (addsUsdMicros === null) return null;
  const facts = { tenantId, accountId, amountCents };
  if (session.payment_status !== "paid") return { ...facts, state: session.status === "expired" ? "expired" : "unpaid" };
  const paymentIntentId = idOf(session.payment_intent);
  if (!paymentIntentId) return null;
  return { ...facts, state: "paid", payment: { livemode, paymentIntentId, checkoutId: session.id, tenantId, accountId, amountUsdMicros: microsOfCents(amountCents), addsUsdMicros } };
}

export function createPayments({ key, webhookSecret, livemode, options = {} }: { key: string; webhookSecret: string | null; livemode: boolean; options?: Stripe.StripeConfig }): Payments {
  const stripe = new Stripe(key, { timeout: 20_000, maxNetworkRetries: 2, telemetry: false, ...options });
  const aboutOf = (event: Stripe.Event): Message | null => {
    if (event.livemode !== livemode) return null;
    if (PAID_EVENTS.has(event.type)) return { about: "checkout", checkoutId: (event.data.object as Stripe.Checkout.Session).id };
    const paymentIntentId = REVERSAL_EVENTS.has(event.type) ? idOf((event.data.object as Stripe.Charge | Stripe.Refund | Stripe.Dispute).payment_intent) : undefined;
    return paymentIntentId ? { about: "reversal", paymentIntentId } : null;
  };
  const asking = async <T>(ask: () => Promise<T>): Promise<T> => {
    try {
      return await ask();
    } catch (error) {
      if (error instanceof Stripe.errors.StripeError) throw new StripeRefused(`${error.type}${error.code ? ` (${error.code})` : ""}`);
      throw error;
    }
  };
  return {
    async open({ tenant, amountCents, returnUrl, requestRef, sale }) {
      const metadata = {
        purpose: sale ? CUSTOMER_PURPOSE : PURPOSE,
        tenant_id: tenant.id,
        amount_usd: decimalOfCents(amountCents),
        ...(sale ? { account_id: sale.accountId, adds_usd: decimalOfMicros(sale.addsUsdMicros) } : {}),
      };
      try {
        const session = await stripe.checkout.sessions.create(
          {
            mode: "payment",
            // Cards, and the wallets that hold them. They are paid at once, where a bank transfer can take days.
            allowed_payment_method_types: ["card"],
            line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: amountCents, product_data: { name: sale?.label ?? (tenant.name ? `Funds for ${tenant.name}` : "Funds for jobs") } } }],
            // Shown and charged in dollars, so what is added is what was paid.
            adaptive_pricing: { enabled: false },
            metadata,
            payment_intent_data: { metadata },
            success_url: returnAddress(returnUrl),
            cancel_url: returnUrl.href,
          },
          { idempotencyKey: `card-payments:${tenant.id}:${sale ? `${sale.accountId}:` : ""}${requestRef}` },
        );
        if (!session.url) throw new StripeRefused("Stripe gave no page to pay on");
        return { id: session.id, url: session.url };
      } catch (error) {
        if (error instanceof Stripe.errors.StripeError) throw new StripeRefused(`${error.type}${error.code ? ` (${error.code})` : ""}`);
        throw error;
      }
    },
    async read(id) {
      try {
        return checkoutOf(await stripe.checkout.sessions.retrieve(id), livemode);
      } catch (error) {
        if (error instanceof Stripe.errors.StripeInvalidRequestError && error.statusCode === 404) return null;
        if (error instanceof Stripe.errors.StripeError) throw new StripeRefused(`${error.type}${error.code ? ` (${error.code})` : ""}`);
        throw error;
      }
    },
    messageAt(body) {
      try {
        return aboutOf(JSON.parse(body.toString("utf8")) as Stripe.Event);
      } catch {
        throw new BadSignature("This isn't a message from Stripe");
      }
    },
    async listenAt(address, key) {
      const url = key ? `${address}?key=${key}` : address;
      const events = [...PAID_EVENTS, ...REVERSAL_EVENTS] as Stripe.WebhookEndpointCreateParams.EnabledEvent[];
      return asking(async () => {
        const all = await stripe.webhookEndpoints.list({ limit: 100 }).autoPagingToArray({ limit: 1000 });
        const ours = all.filter((endpoint) => endpoint.url.split("?")[0] === address);
        const one = ours.find((endpoint) => endpoint.url === url) ?? ours[0];
        if (!one) {
          // One made by hand is somewhere else, and its secret says nothing of where.
          if (!key) return "missing";
          await stripe.webhookEndpoints.create({ url, enabled_events: events, description: "Livepeer card payments. Made and kept up to date by the instance." });
          return "made";
        }
        const wanted = one.enabled_events.includes("*") ? one.enabled_events : [...new Set([...one.enabled_events, ...events])];
        // Whoever made one by hand may have turned it off.
        if (one.url === url && (!key || one.status === "enabled") && wanted.length === one.enabled_events.length) return "unchanged";
        await stripe.webhookEndpoints.update(one.id, { url, enabled_events: wanted as typeof events, ...(key ? { disabled: false } : {}) });
        return "updated";
      });
    },
    messageIn(body, signature) {
      if (!webhookSecret) throw new BadSignature("There is no secret to check a signature with");
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
      } catch {
        throw new BadSignature("This isn't signed with the webhook's secret");
      }
      return aboutOf(event);
    },
    async paidWith(paymentIntentId) {
      const [session] = (await asking(() => stripe.checkout.sessions.list({ payment_intent: paymentIntentId, limit: 1 }))).data;
      const checkout = session ? checkoutOf(session, livemode) : null;
      return checkout?.state === "paid" ? checkout.payment : null;
    },
    async givenBack({ paymentIntentId }) {
      const of = { payment_intent: paymentIntentId, limit: MOST_PER_PAYMENT };
      const [refunds, disputes] = await asking(() => Promise.all([stripe.refunds.list(of), stripe.disputes.list(of)]));
      const cents = [...refunds.data.filter(({ status }) => status !== "failed" && status !== "canceled"), ...disputes.data.filter(({ status }) => DISPUTED.has(status))].reduce((sum, { amount }) => sum + amount, 0);
      return cents === 0 ? 0n : microsOfCents(cents);
    },
  };
}
