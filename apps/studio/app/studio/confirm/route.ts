import { NextResponse, type NextRequest } from "next/server";

import { addresses } from "@/lib/addresses";
import { begin } from "@/lib/oauth";
import { confirmedHref, errandIn } from "@/lib/paths";
import { FLOW_COOKIE, flowOptions, sealedFlow } from "@/lib/session";

/** Sends someone who is signed in to confirm it is them, before an API key is made or replaced. They sign in again at the instance and come back to the same key. */
export async function GET(request: NextRequest) {
  const at = await addresses();
  try {
    const { url, flow } = await begin(at, confirmedHref({ for: errandIn(request.nextUrl.searchParams.get("for")) }), { confirming: true });
    const response = NextResponse.redirect(url);
    response.cookies.set(FLOW_COOKIE, sealedFlow(flow), flowOptions(at));
    return response;
  } catch (cause) {
    console.error("[confirm]", cause);
    return NextResponse.redirect(`${at.app}${confirmedHref({ notice: "failed" })}`);
  }
}
