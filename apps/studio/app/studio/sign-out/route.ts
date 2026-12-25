import { NextResponse, type NextRequest } from "next/server";

import { addresses } from "@/lib/addresses";
import { end } from "@/lib/oauth";
import { SESSION_COOKIE, tokensIn } from "@/lib/session";

/** Signs out here and on the instance. Only this app's own page can ask for it. */
export async function POST(request: NextRequest) {
  const at = await addresses();
  if (request.headers.get("origin") !== at.app) return new NextResponse("Not allowed", { status: 403 });
  const tokens = tokensIn(request.cookies.get(SESSION_COOKIE)?.value);
  if (tokens) await end(at, tokens).catch((cause: unknown) => console.error("[sign-out]", cause));
  const response = NextResponse.redirect(`${at.app}/studio/signed-out`, 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
