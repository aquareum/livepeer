import { NextResponse, type NextRequest } from "next/server";

import { addresses } from "@/lib/addresses";
import { Refused, confirmPerson } from "@/lib/api";
import { SignInRefused, codeIn } from "@/lib/oauth";
import { confirmedHref, returnTo } from "@/lib/paths";
import { FLOW_COOKIE, flowIn, flowOptions } from "@/lib/session";

/** Someone is back from confirming it is them. Hands that to the instance with the sign-in they have here, which stays as it is. */
export async function GET(request: NextRequest) {
  const at = await addresses();
  const to = (path: string) => {
    const response = NextResponse.redirect(`${at.app}${path}`);
    response.cookies.set(FLOW_COOKIE, "", { ...flowOptions(at), maxAge: 0 });
    return response;
  };
  const flow = flowIn(request.cookies.get(FLOW_COOKIE)?.value);
  // Where people choose the gateway, they may have moved to another meanwhile.
  if (!flow?.confirming || flow.instance !== at.instance) return to(confirmedHref({ notice: "failed" }));
  try {
    await confirmPerson(codeIn(at, request.nextUrl.searchParams, flow), flow.verifier);
    return to(returnTo(flow.next));
  } catch (cause) {
    if (!(cause instanceof Refused) && !(cause instanceof SignInRefused)) console.error("[confirm]", cause);
    return to(confirmedHref({ notice: cause instanceof Refused && cause.code === "someone_else" ? "someone-else" : "failed" }));
  }
}
