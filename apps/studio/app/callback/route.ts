import { NextResponse, type NextRequest } from "next/server";

import { appUrl } from "@/lib/env";
import { SignInRefused, finish } from "@/lib/oauth";
import { FLOW_COOKIE, SESSION_COOKIE, SESSION_OPTIONS, flowIn, sealed } from "@/lib/session";

/** Someone is back from the instance, signed in. */
export async function GET(request: NextRequest) {
  const to = (path: string) => {
    const response = NextResponse.redirect(`${appUrl()}${path}`);
    response.cookies.delete(FLOW_COOKIE);
    return response;
  };
  const flow = flowIn(request.cookies.get(FLOW_COOKIE)?.value);
  if (!flow) return to("/signed-out?notice=expired");
  try {
    const tokens = await finish(request.nextUrl.searchParams, flow);
    const response = to("/library");
    response.cookies.set(SESSION_COOKIE, sealed(tokens), SESSION_OPTIONS);
    return response;
  } catch (cause) {
    if (cause instanceof SignInRefused) return to("/signed-out?notice=expired");
    console.error("[callback]", cause);
    return to("/signed-out?notice=unreachable");
  }
}
