import type { Generation, Offering } from "@livepeer/api-client";
import { NextRequest, NextResponse } from "next/server";

import { instance } from "@/lib/instance";
import { authenticate, requestContext } from "@/lib/public-api/auth";
import { runOperation } from "@/lib/public-api/dispatch";
import { FAL_TARGET_HEADER, FalRefusal, appForModel, falCall, falPath, falResult, falStatus, generationInput } from "@/lib/public-api/fal";
import { failureOf } from "@/lib/public-api/failure";
import { publicOrigin } from "@/lib/public-api/instance";
import { ApiError, OPERATIONS } from "@/lib/public-api/operations";

export const dynamic = "force-dynamic";

/** Refusals that say for certain nothing started, so a library that sends the same request again is safe to. */
const SAFE_TO_REPEAT = new Set(["busy", "not_available", "too_many_in_progress", "rate_limited"]);
/** What fal's libraries send again by themselves. */
const REPEATED = new Set([408, 409, 429, 502, 503, 504]);

/** A refusal as fal words one: `detail`, a list for an input at fault. `message` is what its JavaScript library shows. */
function refused(cause: unknown, starting: boolean): NextResponse {
  const { status: found, message, code } = cause instanceof FalRefusal ? { status: cause.status, message: cause.message, code: undefined } : failureOf(cause);
  // Repeating a request that may have started would make, and charge for, a second one.
  const status = starting && REPEATED.has(found) && !SAFE_TO_REPEAT.has(code ?? "") ? 500 : found;
  const field = cause instanceof FalRefusal ? cause.field : null;
  const detail = field ? [{ loc: ["body", field], msg: message, type: "value_error" }] : message;
  return NextResponse.json({ detail, message, ...(code ? { error_type: code } : {}) }, { status, ...(code === "rate_limited" ? { headers: { "Retry-After": String(60 - (Math.floor(Date.now() / 1000) % 60)) } } : {}) });
}

/** The instance's API in the format of fal's queue, for an app that already speaks it. It takes an API key and nothing else. */
async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }): Promise<NextResponse> {
  let starting = false;
  try {
    if (!(await instance()).surfaces.api) throw new FalRefusal(404, "Not found");
    const key = /^(?:key|bearer)\s+(\S+)$/i.exec(request.headers.get("authorization")?.trim() ?? "")?.[1];
    // A browser's cookie is never looked at: a page elsewhere could send one.
    if (!key) throw new FalRefusal(401, "Send an API key from this instance: Authorization: Key <key>");
    const caller = await authenticate(new NextRequest(request.url, { headers: { authorization: `Bearer ${key}` } }));
    if (caller?.via !== "api_key") throw new FalRefusal(401, "That isn't an API key from this instance, or it has been revoked.");

    const target = request.headers.get(FAL_TARGET_HEADER);
    const call = falCall(request.method, falPath((await context.params).path, target));
    if (!call) throw new FalRefusal(404, "fal's queue is answered here: submit, status, result and cancel. Status can't be streamed; ask for it again instead.");

    const given = await requestContext(request, caller);
    const run = (name: string, input: Record<string, unknown>) => runOperation(OPERATIONS.find((operation) => operation.name === name)!, given, input, null);
    const origin = await publicOrigin(request);
    const base = `${origin}/api/fal`;
    const answer = (value: unknown, id: string, status = 200) => NextResponse.json(value, { status, headers: { "x-fal-request-id": id, "Cache-Control": "private, no-store" } });

    if (call.do === "submit") {
      const query = target ? new URL(target).searchParams : request.nextUrl.searchParams;
      if (query.has("fal_webhook")) throw new FalRefusal(422, "A webhook can't be named in a request here. Ask for the status instead, or have an owner of this instance give a shared key an address for notices. Nothing was started.", "fal_webhook");
      const body: unknown = await request.json().catch(() => null);
      if (typeof body !== "object" || body === null || Array.isArray(body)) throw new FalRefusal(422, "The request body isn't a JSON object.", "body");
      const offered = new Set(((await run("list_capabilities", {})) as Offering[]).map(({ app }) => app));
      const input = generationInput(appForModel(call.model, offered), body as Record<string, unknown>);
      starting = true;
      const generation = (await run("create_generation", input)) as Generation;
      return answer({ ...falStatus(generation, base, call.model), status: "IN_QUEUE", queue_position: 0 }, generation.id);
    }
    if (call.do === "cancel") {
      try {
        await run("cancel_generation", { id: call.id });
        return answer({ status: "OK" }, call.id);
      } catch (cause) {
        if (!(cause instanceof ApiError) || cause.code !== "already_started") throw cause;
        return answer({ status: "ALREADY_COMPLETED", detail: cause.message, message: cause.message }, call.id, 400);
      }
    }
    const generation = (await run("get_generation", { id: call.id })) as Generation;
    return answer(call.do === "status" ? falStatus(generation, base, call.model) : falResult(generation, origin), generation.id);
  } catch (cause) {
    return refused(cause, starting);
  }
}

export { handle as GET, handle as POST, handle as PUT };
