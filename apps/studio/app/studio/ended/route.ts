import { NextResponse } from "next/server";

import { addresses } from "@/lib/addresses";
import { SESSION_COOKIE } from "@/lib/session";

/** Where a page sends someone whose sign-in the instance no longer takes. Drops the cookie that opens nothing, so the next page is a guest's. */
export async function GET() {
  const response = NextResponse.redirect(`${(await addresses()).app}/studio/signed-out?notice=ended`);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
