import { NextResponse, type NextRequest } from "next/server";

import { appUrl } from "@/lib/env";
import { end } from "@/lib/oauth";
import { SESSION_COOKIE, tokensIn } from "@/lib/session";

/** Signs out here and disconnects this app on the instance. Only this app's own page can ask for it. */
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== appUrl()) return new NextResponse("Not allowed", { status: 403 });
  const tokens = tokensIn(request.cookies.get(SESSION_COOKIE)?.value);
  if (tokens) await end(tokens).catch((cause: unknown) => console.error("[sign-out]", cause));
  const response = NextResponse.redirect(`${appUrl()}/signed-out`, 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
