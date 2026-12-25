import { NextResponse } from "next/server";

import { appUrl } from "@/lib/env";
import { begin } from "@/lib/oauth";
import { FLOW_COOKIE, FLOW_OPTIONS, sealed } from "@/lib/session";

/** Sends someone to the instance to sign in and say yes to this app. */
export async function GET() {
  try {
    const { url, flow } = await begin();
    const response = NextResponse.redirect(url);
    response.cookies.set(FLOW_COOKIE, sealed(flow), FLOW_OPTIONS);
    return response;
  } catch (cause) {
    console.error("[sign-in]", cause);
    return NextResponse.redirect(`${appUrl()}/?notice=unreachable`);
  }
}
