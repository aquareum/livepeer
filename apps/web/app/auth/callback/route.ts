import { NextResponse, type NextRequest } from "next/server";

import { mayOpenAdmin } from "@/lib/admin-paths";
import { INVITE_PATH } from "@livepeer/api-client/person-invitations";
import { agentConnections } from "@/lib/agents";
import { answerTo } from "@/lib/agents/request";
import { appBeyond } from "@/lib/agents/trusted";
import { isFresh } from "@/lib/auth/fresh";
import { seal, unseal } from "@/lib/auth/seal";
import { admitted } from "@/lib/auth/sign-up";
import { testSignInRefused } from "@/lib/auth/test-sign-in";
import { signInChangeEnd, signInChangePath } from "@/lib/auth/sign-in-methods";
import type { Identity, SignInChange } from "@/lib/auth/types";
import { FLOW_COOKIE, SESSION_COOKIE, STUDIO_COOKIE, SESSION_COOKIE_OPTIONS, SIGNED_OUT_COOKIE, SIGNED_OUT_COOKIE_OPTIONS, authProvider, readSessionValue, sessionSecret, startSession } from "@/lib/auth/session";
import { browserSessions } from "@/lib/browser-sessions";
import { builderKeyFor } from "@/lib/builder-keys";
import { appCallback, devices, mobileEnabled } from "@/lib/devices";
import { returnToApp, type NativeFailure, type NativeFlow } from "@/lib/devices/flow";
import { instance } from "@/lib/instance";
import { mobileConsoleEnabled, operatorDevices } from "@/lib/operator-devices";
import { giveAllToOwner } from "@/lib/operator/own-budget";
import { pausedChanges } from "@/lib/operator/paused-changes";
import { operators } from "@/lib/operators";
import { publicOrigin } from "@/lib/public-api/instance";
import { keptWorkspaces, workspacesAreReal } from "@/lib/workspace-store";

interface Flow {
  state: string;
  codeVerifier: string;
  next: string;
  /** An invitation to the team the sign-in began from, which lets a new person into a closed instance. */
  invitation?: string;
  /** A link for new people the sign-in began from, which lets one in while it has room. */
  personInvitation?: string;
  /** The change to how they sign in that the person went to the provider to make. */
  change?: SignInChange["kind"];
  native?: NativeFlow;
}

/**
 * Completes sign-in: checks the state and exchanges the code. A browser gets a session, and the cookie that opens it. A
 * native app gets a one-time code at its own address, which it exchanges with its verifier for a device
 * session (POST /api/v1/auth/device), so no session ever passes through the browser. A sign-in for the
 * console on a phone ends the same way, with a code for an operator device session
 * (POST /api/v1/auth/operator-device), and only for an operator who signed in at the provider just now.
 *
 * Whether the person is an operator is decided here, from the provider's word and the instance's own team
 * list, and an instance that is closed to new accounts turns away anyone it has never seen (`closed`).
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const origin = await publicOrigin(request);
  const code = params.get("code");
  const flow = unseal<Flow>(request.cookies.get(FLOW_COOKIE)?.value ?? "", sessionSecret());
  const callback = flow?.native ? await appCallback(flow.native.platform) : null;
  const finish = (response: NextResponse) => {
    response.cookies.delete(FLOW_COOKIE);
    return response;
  };

  if (flow?.native && !callback) return finish(new NextResponse("This instance no longer has an app for that platform.", { status: 400 }));
  // The browser's session as it was before this sign-in, if it had one.
  const before = flow?.native ? undefined : request.cookies.get(SESSION_COOKIE)?.value;
  const fail = async (reason: Exclude<NativeFailure, "method">) => {
    if (flow?.native && callback) return finish(returnToApp(callback, { error: reason, state: flow.native.state }));
    // Someone still signed in who was confirming a change in the console goes back to it, to read that nothing was changed.
    const standing = await readSessionValue(before);
    if (standing && flow?.change) return finish(NextResponse.redirect(new URL(signInChangePath(flow.next, flow.change, "failed"), origin)));
    const page = standing ? await pausedChanges().cancel(standing.id) : null;
    return finish(NextResponse.redirect(new URL(page ?? `/sign-in?error=${reason === "expired" || reason === "closed" ? reason : "failed"}`, origin)));
  };

  if (!code || !flow || flow.state !== params.get("state")) return fail("expired");
  // Checked again where the session is made: the test sign-in answers only where the public can't reach.
  if (await testSignInRefused(request)) return fail("failed");
  const redirectUri = new URL("/auth/callback", origin).toString();
  let identity: Identity;
  let authenticatedAt;
  let emailVerified;
  try {
    ({ identity, authenticatedAt, emailVerified } = await (await authProvider()).exchange({ code, redirectUri, codeVerifier: flow.codeVerifier }));
  } catch (error) {
    // Said in the server's log, where the operator can find out why nobody can sign in: which step the
    // provider refused, and its error code. Neither the code nor any token is in it.
    console.error(`[auth] sign-in failed: ${error instanceof Error ? error.message : "unknown error"}`);
    return fail("failed");
  }

  // Someone who went to change how they sign in comes back as themselves. If another person answered at the
  // provider, this browser isn't handed to them.
  if (flow.change) {
    const standing = await readSessionValue(before);
    if (standing?.userId !== identity.userId) return finish(NextResponse.redirect(new URL(standing ? signInChangePath(flow.next, flow.change, "other") : "/sign-in", origin)));
  }

  // Whether they are an operator is the identity provider's word or this instance's own team list.
  const standing = await operators().signIn(identity, identity.role === "operator");
  identity = { ...identity, role: standing.role };

  // An instance that isn't taking new accounts makes no session for someone it has never seen.
  let allowed;
  try {
    allowed = await admitted(identity, standing, flow.invitation ?? null, flow.personInvitation ?? null);
  } catch {
    return fail("failed");
  }
  if (!allowed) {
    // Someone on their way to an app the owner trusts is told there, where they can go on with another account or instance.
    const app = flow.native ? null : await appBeyond(flow.next, origin);
    if (!app) return fail("closed");
    const state = new URL(flow.next, origin).searchParams.get("state");
    const response = finish(NextResponse.redirect(answerTo({ redirectUri: app.redirect_uri, state }, origin, { error: "invitation_required" })));
    // The provider still knows who this was, so the next try has to ask.
    if (!before) response.cookies.set(SIGNED_OUT_COOKIE, "1", SIGNED_OUT_COOKIE_OPTIONS);
    return response;
  }
  if (workspacesAreReal()) await keptWorkspaces().prove(identity.userId, emailVerified ? identity.email : null);
  // Someone who is no longer an operator keeps no console on a phone either.
  if (standing.role === "user") await operatorDevices().revokeUser(identity.userId, "operator role removed");

  if (flow.native?.purpose === "operator" && callback) {
    if (!await mobileConsoleEnabled()) return fail("mobile_console_off");
    // A session the provider already had for this browser doesn't enrol a phone: the sign-in must be new.
    if (!isFresh(authenticatedAt)) return fail("not_fresh");
    // Null for anyone the provider doesn't mark as an operator: no code, so no session.
    const handoff = await operatorDevices().issueCode({ identity, challenge: flow.native.challenge, platform: flow.native.platform });
    if (!handoff) return fail("not_operator");
    return finish(returnToApp(callback, { code: handoff, state: flow.native.state, purpose: "operator" }));
  }

  if (flow.native && callback) {
    if (!await mobileEnabled()) return fail("mobile_off");
    const builderKey = await builderKeyFor(identity);
    const handoff = await devices().issueCode({
      // A device session never does operator work, whoever signs in. It records the role only so the app knows
      // whether to offer the console, which has its own session, key and biometric check.
      identity,
      builderKey: builderKey ? seal(builderKey, sessionSecret()) : null,
      challenge: flow.native.challenge,
      platform: flow.native.platform,
    });
    return finish(returnToApp(callback, { code: handoff, state: flow.native.state }));
  }

  // Someone who came through a link for new people has used it: they go to the front door, not back to the link. An app that brought it is gone back to.
  const destination = flow.next.startsWith(INVITE_PATH) ? "/" : identity.role === "operator" || !flow.next.startsWith("/console") || mayOpenAdmin(flow.next.split(/[?#]/)[0] ?? "", await instance(), false) ? flow.next : "/";
  const response = NextResponse.redirect(new URL(flow.change ? signInChangePath(destination, flow.change, signInChangeEnd(params)) : destination, origin));
  // Not waited for, so that an engine slow to answer keeps nobody from coming in. It says itself when it fails.
  void giveAllToOwner();
  // Their own engine key, made for them the first time: what they run is paid for from their own budget.
  const builderKey = await builderKeyFor(identity);
  // Signing in again, as for a change in the console, replaces this browser's session instead of adding one.
  const replaced = await readSessionValue(before);
  const { token, session } = await startSession(identity, { ...(standing.source ? { operatorSource: standing.source } : {}), authenticatedAt, builderKey, userAgent: request.headers.get("user-agent") });
  // The owner's apps this person is in from this browser stay signed in. Anyone else's end with the session.
  if (replaced?.userId === identity.userId) await agentConnections().moveBrowser(replaced.id, session.id);
  if (before) await browserSessions().end(before);
  // A change the console paused for this sign-in goes on with the same person, and with nobody else.
  // A trip to change how they sign in was for that alone, and confirms nothing else.
  if (replaced && !flow.change) await pausedChanges().signedIn({ from: replaced.id, to: session.id, userId: identity.userId, authenticatedAt });
  response.cookies.set(SESSION_COOKIE, token, SESSION_COOKIE_OPTIONS);
  response.cookies.delete(SIGNED_OUT_COOKIE);
  // Whoever was in Studio on this browser before isn't who is in it now.
  if (replaced?.userId !== identity.userId) response.cookies.delete(STUDIO_COOKIE);
  return finish(response);
}
