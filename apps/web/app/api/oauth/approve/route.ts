import { NextResponse, type NextRequest } from "next/server";

import { agentConnections } from "@/lib/agents";
import { limitFrom } from "@/lib/agents/limit";
import { answerTo, requestIn } from "@/lib/agents/request";
import { trustedApps } from "@/lib/agents/trusted";
import { suspended } from "@/lib/api-keys";
import { getSession, sessionSecret } from "@/lib/auth/session";
import { instance } from "@/lib/instance";
import { moneyShown } from "@/lib/money";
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
  const expired = NextResponse.redirect(new URL("/connect/approve?expired=1", origin), 303);
  // The page was left open too long, or someone else has signed in since. It says what to do.
  if (!session || !asked) return expired;
  if (form.get("decision") !== "approve") return NextResponse.redirect(answerTo(asked, origin, { error: "access_denied", error_description: "The request was declined." }), 303);
  const trusted = asked.trustedAppId === null ? null : await trustedApps().at(asked.redirectUri);
  // An owner stopped trusting it while the page was open, so what the person agreed to no longer holds.
  if (asked.trustedAppId !== (trusted?.id ?? null)) return expired;
  // The form checks this too. One sent without it is not let in as if it had asked for no limit.
  const limitCredits = trusted ? null : limitFrom(form.get("limit") ?? "missing", moneyShown(await instance()));
  if (limitCredits === undefined) return new NextResponse("That spending limit isn't an amount. Go back and change it.", { status: 400 });
  let code: string;
  try {
    code = await agentConnections().approve({ userId: session.userId, clientId: asked.clientId, name: trusted?.name ?? asked.client.name, redirectUri: asked.redirectUri, codeChallenge: asked.codeChallenge, held: await suspended(session.userId), limitCredits, audience: asked.audience, ...(trusted ? { trusted: { appId: trusted.id, person: { name: session.name, email: session.email } } } : {}) });
  } catch (cause) {
    // The app went between being looked up and the connection being written, which refers to it.
    if (trusted && !(await trustedApps().at(asked.redirectUri))) return expired;
    throw cause;
  }
  return NextResponse.redirect(answerTo(asked, origin, { code }), 303);
}
