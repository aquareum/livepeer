import "server-only";

import type { CheckoutReturn } from "@livepeer/api-client";
import { headers } from "next/headers";

import { publicOrigin } from "./public-api/instance";

/** The page a provider's hosted page sends the person back to. */
export const CHECKOUT_RETURN_PATH = "/settings/plan";

/**
 * What the person went to the provider's page for: paying for credit (`checkout`) or adding a card (`card`).
 * The plan page reads the query it names to say how it went.
 */
export type HostedPurpose = "checkout" | "card";

/**
 * Where a provider's hosted page sends the person back to: the plan page, with `?checkout=` or `?card=` saying
 * whether they finished. Built from the configured domain, or else the address the request came in on, as
 * sign-in's callback is.
 */
export async function checkoutReturn(purpose: HostedPurpose = "checkout"): Promise<CheckoutReturn> {
  const incoming = await headers();
  const origin = await publicOrigin({ headers: incoming, nextUrl: { origin: incoming.get("origin") ?? "http://localhost", protocol: `${incoming.get("x-forwarded-proto") ?? "http"}:` } });
  const at = (outcome: "success" | "cancelled") => new URL(`${CHECKOUT_RETURN_PATH}?${purpose}=${outcome}`, origin).toString();
  return { success: at("success"), cancel: at("cancelled") };
}
