import "server-only";

import type { CheckoutReturn } from "@livepeer/api-client";
import { headers } from "next/headers";

import { publicOrigin } from "./public-api/instance";

/** The page a payment page sends the person back to, and the query that says how it went. */
export const CHECKOUT_RETURN_PATH = "/settings/plan";

/**
 * Where a provider's payment page sends the person back to: the plan page, saying whether they paid. Built from
 * the configured domain, or else the address the request came in on, as sign-in's callback is.
 */
export async function checkoutReturn(): Promise<CheckoutReturn> {
  const incoming = await headers();
  const origin = await publicOrigin({ headers: incoming, nextUrl: { origin: incoming.get("origin") ?? "http://localhost", protocol: `${incoming.get("x-forwarded-proto") ?? "http"}:` } });
  const at = (outcome: "success" | "cancelled") => new URL(`${CHECKOUT_RETURN_PATH}?checkout=${outcome}`, origin).toString();
  return { success: at("success"), cancel: at("cancelled") };
}
