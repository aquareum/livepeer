import { createHash } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { instance } from "@/lib/instance";
import { authenticate, carriesAppToken, carriesDeviceToken, guest, requestContext, type Caller } from "@/lib/public-api/auth";
import { runOperation } from "@/lib/public-api/dispatch";
import { failureOf, missingFrom } from "@/lib/public-api/failure";
import { publicOrigin } from "@/lib/public-api/instance";
import { ApiError, matchOperation } from "@/lib/public-api/operations";

export const dynamic = "force-dynamic";

/** A refusal. One for asking too often says how many seconds are left of the minute it is counted in. */
const error = (status: number, message: string, code?: string) =>
  NextResponse.json({ error: { status, message, ...(code ? { code } : {}) } }, { status, ...(code === "rate_limited" ? { headers: { "Retry-After": String(60 - (Math.floor(Date.now() / 1000) % 60)) } } : {}) });

/**
 * A read, with an ETag. A client following work in progress sends it back as If-None-Match and, while
 * nothing has changed, gets 304 with no body. `no-cache` means "check every time", not "don't keep".
 */
function read(request: NextRequest, value: unknown) {
  const body = JSON.stringify(value);
  const etag = `W/"${createHash("sha1").update(body).digest("base64url")}"`;
  const headers = { ETag: etag, "Cache-Control": "private, no-cache", Vary: "Authorization, Cookie" };
  if (request.headers.get("if-none-match") === etag) return new NextResponse(null, { status: 304, headers });
  return new NextResponse(body, { status: 200, headers: { ...headers, "Content-Type": "application/json" } });
}

/** The instance's REST API: one route per operation in the registry. */
async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const match = matchOperation(request.method, (await context.params).path);
  const bearer = request.headers.has("authorization");
  // With the API surface off, the instance still answers its own apps: people signed in to them, and what
  // a guest can see before signing in.
  if (!(await instance()).surfaces.api && !(carriesDeviceToken(request) || carriesAppToken(request) || (!bearer && match?.operation.public))) return error(404, "Not found");

  let caller: Caller | null;
  try {
    caller = await authenticate(request);
  } catch (cause) {
    if (cause instanceof ApiError) return error(cause.status, cause.message, cause.code);
    throw cause;
  }
  // The token may be an agent's rather than one of the instance's own apps, and agents are among those the API is off for.
  if (caller?.via === "agent" && !(await instance()).surfaces.api) return error(404, "Not found");
  // A guest can call what a guest can see on the web; it runs as the instance's default account.
  caller ??= match?.operation.public && !bearer ? await guest() : null;
  if (!caller) {
    const refused = error(401, bearer ? "That token isn't valid, or it has been revoked." : "Send an API key as a bearer token: Authorization: Bearer <key>", "signed_out");
    // How an app learns that its person can sign in here, and where to start (`docs/agents.md`).
    const { surfaces } = await instance();
    if (surfaces.api || surfaces.app) refused.headers.set("WWW-Authenticate", `Bearer ${bearer ? 'error="invalid_token", ' : ""}resource_metadata="${await publicOrigin(request)}/.well-known/oauth-protected-resource/api/v1"`);
    return refused;
  }
  if (!match) return error(404, "No such operation. GET /api/v1 lists them. OpenAI's format is taken for models, images and videos.");

  // A page can be left open while its person moves to another workspace in the next tab. What it asks for isn't charged there.
  const drawnFor = request.headers.get("livepeer-workspace");
  if (drawnFor && caller.account && drawnFor !== (caller.sender?.workspaceId ?? caller.account.user.id)) return error(409, "You moved to another workspace in another tab. Reload this page to go on.", "workspace_changed");

  let body: Record<string, unknown> = {};
  if (request.method !== "GET" && request.method !== "DELETE") {
    try {
      const text = await request.text();
      body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      return error(400, "The request body isn't valid JSON.");
    }
  }
  // A phone's changes are signed over the body it sends, so nothing in the address may add to or alter it.
  const query = request.method === "GET" || request.method === "DELETE" || caller.via !== "operator_device" ? Object.fromEntries(request.nextUrl.searchParams) : {};
  const input = { ...query, ...body, ...match.params };

  const missing = missingFrom(match.operation.input, input);
  if (missing) return error(missing.status, missing.message, missing.code);

  try {
    const value = await runOperation(match.operation, await requestContext(request, caller), input, request.headers.get("x-operator-proof"));
    return request.method === "GET" ? read(request, value) : NextResponse.json(value);
  } catch (cause) {
    const { status, message, code } = failureOf(cause);
    return error(status, message, code);
  }
}

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST, handle as PUT };
