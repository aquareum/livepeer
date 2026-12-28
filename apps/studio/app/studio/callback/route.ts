import { NextResponse, type NextRequest } from "next/server";

import { addresses } from "@/lib/addresses";
import { anyGateway, appSecret } from "@/lib/env";
import { gatewayAt, keptGateways, look } from "@/lib/gateway/browser";
import { GATEWAYS_COOKIE, sealedKept, using } from "@/lib/gateway/kept";
import { SignInRefused, finish } from "@/lib/oauth";
import { gatewayHref, returnTo } from "@/lib/paths";
import { FLOW_COOKIE, TURNED_AWAY_COOKIE, flowIn, flowOptions, gatewaysOptions, sealedTokens, sealedTurnedAway, sessionCookie, sessionOptions } from "@/lib/session";

/** Someone is back from the instance, signed in. */
export async function GET(request: NextRequest) {
  const flow = flowIn(request.cookies.get(FLOW_COOKIE)?.value);
  // Where people choose the gateway, they are back from the one the sign-in began at, which may not be the one in use.
  const at = anyGateway() ? gatewayAt(flow?.instance ?? "") : await addresses();
  const to = (path: string) => {
    const response = NextResponse.redirect(`${at.app}${path}`);
    response.cookies.set(FLOW_COOKIE, "", { ...flowOptions(at), maxAge: 0 });
    return response;
  };
  if (!flow) return to("/studio/signed-out?notice=expired");
  try {
    const tokens = await finish(at, request.nextUrl.searchParams, flow);
    const response = to(returnTo(flow.next));
    response.cookies.set(sessionCookie(at), sealedTokens(at, tokens), sessionOptions(at));
    if (at.chosen) {
      const looked = await look(at.instance);
      const gateway = "found" in looked ? looked.found : { url: at.instance, name: new URL(at.instance).host, symbol: null, tint: true, color: null };
      response.cookies.set(GATEWAYS_COOKIE, sealedKept(using(await keptGateways(), gateway), appSecret()), gatewaysOptions(at));
    }
    return response;
  } catch (cause) {
    if (cause instanceof SignInRefused) {
      const why = cause.code === "invitation_required" ? "invitation" : cause.code === "not_allowed" ? "not-allowed" : null;
      if (at.chosen && why) {
        const response = to(gatewayHref(at.instance, why));
        response.cookies.set(TURNED_AWAY_COOKIE, sealedTurnedAway(at.instance), flowOptions(at));
        return response;
      }
      return to(`/studio/signed-out?notice=${cause.code === "invitation_required" ? "invitation" : "expired"}`);
    }
    console.error("[callback]", cause);
    return to("/studio/signed-out?notice=unreachable");
  }
}
