import { NextResponse } from "next/server";

import { appUrl } from "@/lib/env";
import { begin } from "@/lib/oauth";
import { FLOW_COOKIE, FLOW_OPTIONS, sealed } from "@/lib/session";

/** Sends someone to sign in. The page they see calls this Studio, and one who is signed in already sees none. */
export async function GET() {
  try {
    const { url, flow } = await begin();
    const response = NextResponse.redirect(url);
    response.cookies.set(FLOW_COOKIE, sealed(flow), FLOW_OPTIONS);
    return response;
  } catch (cause) {
    console.error("[sign-in]", cause);
    return NextResponse.redirect(`${appUrl()}/signed-out?notice=unreachable`);
  }
}
