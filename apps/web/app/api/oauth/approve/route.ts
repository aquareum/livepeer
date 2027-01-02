import { NextResponse, type NextRequest } from "next/server";

import { agentConnections } from "@/lib/agents";
import { confirmFirst, confirmationCode } from "@/lib/agents/confirmation";
import { isDesktopStudio, letDesktopIn } from "@/lib/agents/desktop-studio";
import { limitFrom } from "@/lib/agents/limit";
import { answerTo, requestIn } from "@/lib/agents/request";
import { accounts, workspaceOf } from "@/lib/api";
import { suspended } from "@/lib/api-keys";
import { getSession, sessionSecret } from "@/lib/auth/session";
import { instance } from "@/lib/instance";
import { moneyIn, moneyShown } from "@/lib/money";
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
  const config = await instance();
  // Studio on a computer is its person's own app, with no spending limit to choose. Nothing else gets a token for the API here.
  if (asked.audience === "api") {
    if (!isDesktopStudio(asked.redirectUri) || !config.surfaces.app) return new NextResponse("Not allowed", { status: 403 });
    // Only a recent sign-in confirms anything. The page was shown for one, and may have been left open.
    if (asked.confirming) return NextResponse.redirect(answerTo(asked, origin, confirmFirst(new URLSearchParams(), session) === null ? { code: confirmationCode(asked, session, sessionSecret()) } : { error: "login_required" }), 303);
    return NextResponse.redirect(answerTo(asked, origin, { code: await letDesktopIn(asked, session, request.headers.get("user-agent")) }), 303);
  }
  // The form checks this too. One sent without it is not let in as if it had asked for no limit.
  // One of the person's own, which the page offered: membership is read again here.
  const wanted = form.get("workspace") || (await accounts())?.current;
  const chosen = (await accounts())?.accounts.find(({ id }) => id === wanted);
  if (!chosen) return new NextResponse("You're no longer in that workspace. Go back and choose another.", { status: 400 });
  const money = moneyIn(chosen.paid_by, moneyShown(config));
  const limitCredits = limitFrom(form.get("limit") ?? "missing", money);
  // The page asks for a daily limit only when someone adds one.
  const dailyLimitCredits = limitFrom(form.get("daily_limit") ?? "", money);
  if (limitCredits === undefined || dailyLimitCredits === undefined) return new NextResponse("That spending limit isn't an amount. Go back and change it.", { status: 400 });
  const code = await agentConnections().approve({ userId: session.userId, clientId: asked.clientId, name: asked.client.name, redirectUri: asked.redirectUri, codeChallenge: asked.codeChallenge, held: await suspended(session.userId), limitCredits, dailyLimitCredits, audience: asked.audience, workspaceId: await workspaceOf({ ...session, workspaceId: chosen.id }) });
  return NextResponse.redirect(answerTo(asked, origin, { code }), 303);
}
