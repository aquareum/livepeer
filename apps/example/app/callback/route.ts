import { NextResponse, type NextRequest } from "next/server";

import { appUrl } from "@/lib/env";
import { SignInRefused, finish } from "@/lib/oauth";
import { FLOW_COOKIE, SESSION_COOKIE, SESSION_OPTIONS, flowIn, sealed } from "@/lib/session";

/** Someone is back from the instance, with a yes or a no. */
export async function GET(request: NextRequest) {
  const back = (notice?: string) => {
    const response = NextResponse.redirect(`${appUrl()}/${notice ? `?notice=${notice}` : ""}`);
    response.cookies.delete(FLOW_COOKIE);
    return response;
  };
  const flow = flowIn(request.cookies.get(FLOW_COOKIE)?.value);
  if (!flow) return back("expired");
  try {
    const tokens = await finish(request.nextUrl.searchParams, flow);
    const response = back();
    response.cookies.set(SESSION_COOKIE, sealed(tokens), SESSION_OPTIONS);
    return response;
  } catch (cause) {
    if (cause instanceof SignInRefused) return back(cause.code === "access_denied" ? "declined" : "expired");
    console.error("[callback]", cause);
    return back("unreachable");
  }
}
