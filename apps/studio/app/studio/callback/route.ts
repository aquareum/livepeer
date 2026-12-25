import { NextResponse, type NextRequest } from "next/server";

import { addresses } from "@/lib/addresses";
import { SignInRefused, finish } from "@/lib/oauth";
import { returnTo } from "@/lib/paths";
import { FLOW_COOKIE, SESSION_COOKIE, flowIn, sealed, sessionOptions } from "@/lib/session";

/** Someone is back from the instance, signed in. */
export async function GET(request: NextRequest) {
  const at = await addresses();
  const to = (path: string) => {
    const response = NextResponse.redirect(`${at.app}${path}`);
    response.cookies.delete(FLOW_COOKIE);
    return response;
  };
  const flow = flowIn(request.cookies.get(FLOW_COOKIE)?.value);
  if (!flow) return to("/studio/signed-out?notice=expired");
  try {
    const tokens = await finish(at, request.nextUrl.searchParams, flow);
    const response = to(returnTo(flow.next));
    response.cookies.set(SESSION_COOKIE, sealed(tokens), sessionOptions(at));
    return response;
  } catch (cause) {
    if (cause instanceof SignInRefused) return to("/studio/signed-out?notice=expired");
    console.error("[callback]", cause);
    return to("/studio/signed-out?notice=unreachable");
  }
}
