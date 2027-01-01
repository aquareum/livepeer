import { NextResponse, after, type NextRequest } from "next/server";

import { addresses } from "@/lib/addresses";
import { anyGateway, appSecret } from "@/lib/env";
import { gatewayAt, keptGateways, look } from "@/lib/gateway/browser";
import { GATEWAYS_COOKIE, dropped, nameless, sealedKept, using } from "@/lib/gateway/kept";
import { SignInRefused, end, finish } from "@/lib/oauth";
import { gatewayHref, returnTo } from "@/lib/paths";
import { FLOW_COOKIE, TURNED_AWAY_COOKIE, flowIn, flowOptions, gatewaysOptions, sealedTokens, sealedTurnedAway, sessionCookie, sessionOptions, tokensAt } from "@/lib/session";

/** Someone is back from the instance, signed in. */
export async function GET(request: NextRequest) {
  const flow = flowIn(request.cookies.get(FLOW_COOKIE)?.value);
  // They were signed in all along and only confirmed it is them. The page that hands that in needs their token, which the proxy keeps fresh.
  if (flow?.confirming) return NextResponse.redirect(`${(anyGateway() ? gatewayAt(flow.instance) : await addresses()).app}/studio/confirm/done${request.nextUrl.search}`);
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
      const gateway = "found" in looked ? looked.found : nameless(at.instance);
      const before = await keptGateways();
      const kept = using(before, gateway);
      response.cookies.set(GATEWAYS_COOKIE, sealedKept(kept, appSecret()), gatewaysOptions(at));
      // One that made room is signed out of, as when it is forgotten.
      for (const url of dropped(before, kept)) {
        const old = gatewayAt(url);
        const signedIn = tokensAt(old, request.cookies);
        if (signedIn) after(() => end(old, signedIn).catch((cause: unknown) => console.error("[sign-out]", cause)));
        response.cookies.delete(sessionCookie(old));
      }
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
