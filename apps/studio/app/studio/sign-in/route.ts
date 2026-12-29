import { NextResponse, type NextRequest } from "next/server";

import { addresses } from "@/lib/addresses";
import { begin } from "@/lib/oauth";
import { returnTo } from "@/lib/paths";
import { FLOW_COOKIE, flowOptions, sealedFlow } from "@/lib/session";

/** Sends someone to sign in. The page they see calls this Studio, and one who is signed in already sees none. */
export async function GET(request: NextRequest) {
  const at = await addresses();
  try {
    const asked = request.nextUrl.searchParams;
    const { url, flow } = await begin(at, returnTo(asked.get("next")), { method: asked.get("method") ?? undefined });
    const response = NextResponse.redirect(url);
    response.cookies.set(FLOW_COOKIE, sealedFlow(flow), flowOptions(at));
    return response;
  } catch (cause) {
    console.error("[sign-in]", cause);
    return NextResponse.redirect(`${at.app}/studio/signed-out?notice=unreachable`);
  }
}
