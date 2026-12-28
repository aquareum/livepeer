/** Everything this service asks of Stripe. The rest of it sees a checkout as below, and never Stripe's own objects. */
import Stripe from "stripe";

import type { Tenant } from "./engine";
import { decimalOfCents, microsOfCents } from "./money";
import type { PaidPayment } from "./store";

/** Marks a payment as one that adds to a tenant's funds, so that nothing else sold on the same Stripe account can. */
const PURPOSE = "livepeer_grant_funding";

export type Checkout =
  | { state: "unpaid" | "expired"; tenantId: string; amountCents: number }
  | { state: "paid"; tenantId: string; amountCents: number; payment: PaidPayment };

export interface CheckoutInput {
  tenant: Tenant;
  amountCents: number;
  /** Where the payer is sent back to. `card_payment` is added to it, with the checkout's id, once they have paid. */
  returnUrl: URL;
  /** Names this one press of the button, so that a repeat gives the same page. */
  requestRef: string;
}

export interface Payments {
  open(input: CheckoutInput): Promise<{ id: string; url: string }>;
  /** Null when there is no such checkout, or it isn't one of this service's. */
  read(id: string): Promise<Checkout | null>;
  /** The checkout a signed message from Stripe is about, or null for a message of another kind. Throws `BadSignature`. */
  checkoutIn(body: Buffer, signature: string): string | null;
}

export class BadSignature extends Error {}
export class StripeRefused extends Error {}

const PAID_EVENTS: ReadonlySet<string> = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);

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
  if (metadata?.purpose !== PURPOSE || !tenantId || session.mode !== "payment" || session.livemode !== livemode) return null;
  if (session.currency !== "usd" || amountCents === null || metadata.amount_usd !== decimalOfCents(amountCents)) return null;
  if (session.payment_status !== "paid") return { state: session.status === "expired" ? "expired" : "unpaid", tenantId, amountCents };
  const intent = session.payment_intent;
  const paymentIntentId = typeof intent === "string" ? intent : intent?.id;
  if (!paymentIntentId) return null;
  return { state: "paid", tenantId, amountCents, payment: { livemode, paymentIntentId, checkoutId: session.id, tenantId, amountUsdMicros: microsOfCents(amountCents) } };
}

export function createPayments({ key, webhookSecret, livemode, options = {} }: { key: string; webhookSecret: string; livemode: boolean; options?: Stripe.StripeConfig }): Payments {
  const stripe = new Stripe(key, { timeout: 20_000, maxNetworkRetries: 2, telemetry: false, ...options });
  return {
    async open({ tenant, amountCents, returnUrl, requestRef }) {
      const metadata = { purpose: PURPOSE, tenant_id: tenant.id, amount_usd: decimalOfCents(amountCents) };
      try {
        const session = await stripe.checkout.sessions.create(
          {
            mode: "payment",
            // Cards, and the wallets that hold them. They are paid at once, where a bank transfer can take days.
            allowed_payment_method_types: ["card"],
            line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: amountCents, product_data: { name: tenant.name ? `Funds for ${tenant.name}` : "Funds for jobs" } } }],
            // Shown and charged in dollars, so what is added is what was paid.
            adaptive_pricing: { enabled: false },
            metadata,
            payment_intent_data: { metadata },
            success_url: returnAddress(returnUrl),
            cancel_url: returnUrl.href,
          },
          { idempotencyKey: `card-payments:${tenant.id}:${requestRef}` },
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
    checkoutIn(body, signature) {
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
      } catch {
        throw new BadSignature("This isn't signed with the webhook's secret");
      }
      if (event.livemode !== livemode || !PAID_EVENTS.has(event.type)) return null;
      return (event.data.object as Stripe.Checkout.Session).id;
    },
  };
}
