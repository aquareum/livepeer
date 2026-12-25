import { NextResponse } from "next/server";

import { addresses } from "@/lib/addresses";

/** An invitation's link is answered on the instance, which also signs in someone who is new. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  return NextResponse.redirect(`${(await addresses()).instance}/join/${encodeURIComponent((await params).token)}`);
}
