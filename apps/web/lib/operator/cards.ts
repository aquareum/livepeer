import "server-only";

import { CardPaymentsError, type CardLimits, type CardPayment } from "@livepeer/api-client";

import { env } from "../env";
import { origin } from "../origin";
import { paymentProvider } from "./client";

/** Whether this instance's clearinghouse takes cards. On sample data, naming any address shows Funding as it is there. */
export const paysByCard = (): boolean => Boolean(env("CARD_PAYMENTS_URL"));

/** What can be paid by card at once. Null when the clearinghouse's card payments don't answer. */
export async function cardLimits(): Promise<CardLimits | null> {
  return (await paymentProvider(true)).cards.limits().catch(() => null);
}

const REFUSALS: Record<string, string> = {
  amount_out_of_range: "Your clearinghouse doesn't take that amount. Choose another.",
  bad_return_url: "Paying by card needs this instance to be at an https address, so you can come back to it.",
  not_authenticated: "Your clearinghouse didn't accept this instance's key. ENGINE_READER_TOKEN must be an auditor key of its tenant.",
};

/** Opens the page to pay on, or says why it can't. Nothing is charged by asking. */
export async function startCardPayment(amountUsd: number, requestRef: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) return { ok: false, error: "The amount has to be more than nothing." };
  try {
    const { cards } = await paymentProvider(true);
    const { url } = await cards.start({ amount: { amount: amountUsd.toFixed(2), currency: "USD" }, returnUrl: `${await origin()}/console/funding`, requestRef });
    return { ok: true, url };
  } catch (error) {
    const known = error instanceof CardPaymentsError && error.code ? REFUSALS[error.code] : undefined;
    return { ok: false, error: known ?? "The payment page didn't open, and nothing was charged. Try again." };
  }
}

export async function readCardPayment(id: string): Promise<CardPayment | null> {
  return (await paymentProvider(true)).cards.read(id);
}
