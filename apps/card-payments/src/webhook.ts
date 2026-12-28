/**
 * Has Stripe tell this service about payments, so that nobody sets a webhook up by hand.
 *
 * Stripe gives a webhook's signing secret once, when it is made, and this service keeps no secrets. So its address carries a key made
 * from the Stripe key instead, which only somebody who holds that could know. The message behind it still isn't believed:
 * what was paid or given back is always asked of Stripe.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

import type { Log } from "./credit";
import { StripeRefused, type Payments } from "./stripe";

const AGAIN_AFTER_MS = 5 * 60_000;
const LOOK_EVERY_MS = 60 * 60_000;

export const webhookKey = (stripeKey: string): string => createHmac("sha256", stripeKey).update("livepeer-card-payments-webhook:v1").digest("hex");

export function sameKey(given: string | null, key: string): boolean {
  const [a, b] = [Buffer.from(given ?? ""), Buffer.from(key)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** `ready`: Stripe tells it. `trying`: not yet. `off`: Stripe has no way to reach it, so payments are added when the payer comes back. `by_hand`: somebody made the webhook. */
export type WebhookState = "ready" | "trying" | "off" | "by_hand";

export function createWebhook({ payments, address, stripeKey, byHand, log, now = Date.now }: { payments: Pick<Payments, "listenAt">; address: string | null; stripeKey: string; byHand: boolean; log: Log; now?: () => number }) {
  let state: WebhookState = byHand ? "by_hand" : address ? "trying" : "off";
  let next = 0;
  return {
    state: () => state,
    /** Makes the webhook, or brings the one that is there up to date. To be called again and again: one that somebody deletes or turns off at Stripe is put back within the hour. */
    async ensure(): Promise<void> {
      if (!address || now() < next) return;
      try {
        const did = await payments.listenAt(address, byHand ? null : webhookKey(stripeKey));
        // One made by hand is its maker's to change, so it is only looked at when the service starts.
        next = byHand ? Infinity : now() + LOOK_EVERY_MS;
        if (state !== "ready" || did !== "unchanged") log("info", "Stripe's webhook is set up", { did });
        if (!byHand) state = "ready";
      } catch (error) {
        next = now() + AGAIN_AFTER_MS;
        if (!(error instanceof StripeRefused)) throw error;
        log("error", "couldn't set up Stripe's webhook, and will try again: the key has to be allowed to write Webhook Endpoints", { reason: error.message });
      }
    },
  };
}

export type Webhook = ReturnType<typeof createWebhook>;
