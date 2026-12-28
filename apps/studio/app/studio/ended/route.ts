import { NextResponse } from "next/server";

import { addresses } from "@/lib/addresses";
import { sessionCookie } from "@/lib/session";

/** Where a page sends someone whose sign-in the instance no longer takes. Drops the cookie that opens nothing, so the next page is a guest's. */
export async function GET() {
  const at = await addresses();
  const response = NextResponse.redirect(`${at.app}/studio/signed-out?notice=ended`);
  response.cookies.delete(sessionCookie(at));
  return response;
}
