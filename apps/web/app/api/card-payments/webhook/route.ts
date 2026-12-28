import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Stripe's messages are a few kilobytes. */
const LARGEST = 256 * 1024;

/**
 * Passes Stripe's messages on to the instance's card payment service, so that the service needs no address of its own on
 * the internet. Nothing is read or believed here: the service checks that it is from Stripe, by the key in the address it gave Stripe or by
 * the signature over the message as it was sent.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const service = env("CUSTOMER_PAYMENTS_URL");
  const signature = request.headers.get("stripe-signature");
  if (!service || !signature) return new NextResponse(null, { status: 404 });
  if (Number(request.headers.get("content-length") ?? 0) > LARGEST) return new NextResponse(null, { status: 413 });
  const body = await request.arrayBuffer();
  if (body.byteLength > LARGEST) return new NextResponse(null, { status: 413 });
  const to = new URL("/stripe/webhook", service);
  const key = request.nextUrl.searchParams.get("key");
  if (key) to.searchParams.set("key", key.slice(0, 100));
  try {
    const answer = await fetch(to, { method: "POST", headers: { "stripe-signature": signature, "content-type": "application/json" }, body, redirect: "error", signal: AbortSignal.timeout(45_000) });
    return new NextResponse(null, { status: answer.status });
  } catch {
    // Stripe sends it again later.
    return new NextResponse(null, { status: 503 });
  }
}
