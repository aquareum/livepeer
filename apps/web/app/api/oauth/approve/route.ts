import { NextResponse, type NextRequest } from "next/server";

import { agentConnections } from "@/lib/agents";
import { answerTo, requestIn } from "@/lib/agents/request";
import { suspended } from "@/lib/api-keys";
import { getSession, sessionSecret } from "@/lib/auth/session";
import { publicOrigin, requestOrigin } from "@/lib/public-api/instance";

export const dynamic = "force-dynamic";

/** The approval page's answer. It is taken only from this instance's own page, for the person it was shown to. */
export async function POST(request: NextRequest) {
  const origin = await publicOrigin(request);
  const from = request.headers.get("origin");
  if (from !== origin && from !== requestOrigin(request)) return new NextResponse("Not allowed", { status: 403 });
  const session = await getSession();
  const form = new URLSearchParams(await request.text());
  const asked = session ? requestIn(form.get("ticket") ?? "", session.userId, sessionSecret()) : null;
  // The page was left open too long, or someone else has signed in since. It says what to do.
  if (!session || !asked) return NextResponse.redirect(new URL("/connect/approve?expired=1", origin), 303);
  if (form.get("decision") !== "approve") return NextResponse.redirect(answerTo(asked, origin, { error: "access_denied", error_description: "The request was declined." }), 303);
  const code = await agentConnections().approve({ userId: session.userId, clientId: asked.clientId, name: asked.client.name, redirectUri: asked.redirectUri, codeChallenge: asked.codeChallenge, held: await suspended(session.userId) });
  return NextResponse.redirect(answerTo(asked, origin, { code }), 303);
}
