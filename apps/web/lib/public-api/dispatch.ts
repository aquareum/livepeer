import { OutcomeUnknown } from "@livepeer/api-client";

import { runWithinLimits, spenderOf } from "../agents/spending";
import { SIGN_IN_AGAIN, needsRecentSignIn } from "../auth/fresh";
import { FAILED, recorded } from "../operator-devices/recording";
import { runForTeamAgent } from "../team-agents/reads";
import { inDollars, ownerPays } from "./dollars";
import { notingFirstCall } from "./first-call";
import { ApiError, changedBy, roleRefused, type Context, type Operation } from "./operations";

/**
 * What an operator device session may call besides the operator operations marked for phones: what the app
 * needs to draw itself, and the session's own plumbing. Everything else a user can do is refused, so the
 * console's session can never run a job or spend credit.
 */
export const OPEN_TO_OPERATOR_DEVICES: readonly string[] = ["get_instance", "get_me", "create_operator_challenge", "unlock_operator_device_session", "delete_operator_device_session"];

/** Why something about plans is refused where the owner pays. */
export const NO_PLANS = "This instance doesn't sell anything, so it has no plans.";

/** What a change acted on, for the audit log. */
const target = (input: Record<string, unknown>): string | null => [input.id, input.user_id, input.app].find((value) => typeof value === "string") as string | undefined ?? null;

/**
 * Runs an operation for a caller. This is the only place an operation's `run` is called for a request, and
 * the one place the rules for an operator's phone are applied, in order, refusing at the first failure:
 * the console is offered on phones; the operation is one a phone may call (an allow-list: no mark means web
 * only); the caller's role on the team allows it; a read needs an unlocked session; a change needs its own unused proof for exactly this operation
 * and input. Refusals and changes are written to the audit log. The `operator(context)` guard inside each
 * operator operation stays as the second line.
 * An agent on the team may look at what agents are allowed to see, post what it found and, where an owner let it, cancel a stuck job. Nothing else (`runForTeamAgent`).
 * An agent someone signed in to, and a person's API key, are held to their spending limits (`runWithinLimits`).
 * Where the owner pays, what is sold (plans) is refused. Every answer carries its amounts in dollars too.
 */
export const runOperation = async (operation: Operation, context: Context, input: Record<string, unknown>, proof: string | null): Promise<unknown> =>
  inDollars(await answerOf(operation, context, input, proof), context.instance.credits_per_usd ?? 100, { only: false });

/** The same, with amounts only in the credits they are held in, for a caller that puts them in words of its own. */
export async function answerOf(operation: Operation, context: Context, input: Record<string, unknown>, proof: string | null): Promise<unknown> {
  return notingFirstCall(operation, context, input, () => carryOut(operation, context, input, proof));
}

async function carryOut(operation: Operation, context: Context, input: Record<string, unknown>, proof: string | null): Promise<unknown> {
  if (context.via === "team_agent") return runForTeamAgent(operation, context, input, (given) => operation.run(context, given));
  if (context.via !== "operator_device") {
    if (operation.characters && !context.instance.content.characters) throw new ApiError(403, "This instance doesn't offer characters.", "characters_off");
    if (operation.plans === "refused" && ownerPays(context.instance)) throw new ApiError(403, NO_PLANS, "selling_off");
    if (!roleAllows(operation, context)) throw roleRefused();
    // A read can need a role too, and is still not a change.
    const change = operation.operator && operation.method !== "GET" && operation.needs !== "self" ? operation.needs : undefined;
    const changing = change !== undefined;
    // A browser session lasts for as long as it is used, so an operator's change asks for a recent sign-in, unless it is an everyday one.
    if (context.signInStale && change && needsRecentSignIn(change, operation.lasting?.(input))) throw new ApiError(403, SIGN_IN_AGAIN, "sign_in_again");
    // A team member's change over the API is recorded as one on the web is. Someone who isn't on the team is refused by the operation, and leaves nothing.
    const changes = changing && context.operator !== null;
    const run = (operation: Operation, given: Record<string, unknown>) =>
      changes
        ? recorded(
            {
              audit: () => context.audit,
              operation: operation.name,
              target: target(given),
              actor: changedBy(context),
              detail: (ended) => {
                if (!("thrown" in ended)) return describeChange(operation.name, given) ?? "Done.";
                // A request that asked for something impossible was never a change.
                return ended.thrown instanceof ApiError && ended.thrown.status < 500 ? null : `${FAILED}it didn't go through`;
              },
            },
            () => Promise.resolve(operation.run(context, given)),
          )
        : operation.run(context, given);
    const spender = spenderOf(context);
    try {
      return await (spender ? runWithinLimits(spender, operation, context, input, run) : run(operation, input));
    } catch (cause) {
      // A caller who named no reference is told the one that was used: it is the only safe one to repeat with.
      if (cause instanceof OutcomeUnknown) throw new ApiError(504, `It isn't known yet whether this was added. Repeat the request with operation_ref ${cause.operationRef}, and it is added once.`, "outcome_unknown");
      throw cause;
    }
  }

  const session = context.operatorDevice;
  // An operator-device caller without its session can't be checked, so it can't be served.
  if (!session) throw new ApiError(401, "That token isn't valid, or it has been revoked.", "signed_out");
  const actor = { userId: session.userId, name: session.name, deviceId: session.id, deviceName: session.deviceName };
  /** Writes the refusal down and answers with the error to throw. */
  const refusal = async (status: number, message: string, code: string): Promise<ApiError> => {
    await context.audit.write("refused", actor, { operation: operation.name, target: target(input), detail: code });
    return new ApiError(status, message, code);
  };

  if (!context.instance.surfaces.mobile_console) throw new ApiError(403, "This service doesn't offer its console on phones.", "mobile_console_off");
  if (!(await context.operatorDevices.allow(session.id))) throw await refusal(429, "Too many requests from this phone. Wait a minute.", "rate_limited");

  if (!operation.operator) {
    if (!OPEN_TO_OPERATOR_DEVICES.includes(operation.name)) throw await refusal(403, "The console's session can't do this. Use the app itself.", "operator_session");
    return operation.run(context, input);
  }
  if (operation.plans === "refused" && ownerPays(context.instance)) throw await refusal(403, NO_PLANS, "selling_off");
  if (!operation.mobile) throw await refusal(403, "This is done on the web console, not on a phone.", "web_only");

  if (!roleAllows(operation, context)) throw await refusal(403, "Your role on this team doesn't allow that. An owner can do it, or change your role.", "role");

  if (operation.mobile === "read") {
    if (!context.operatorDevices.unlocked(session)) throw await refusal(401, "The console is locked on this phone.", "locked");
    return operation.run(context, input);
  }

  if (!proof) throw await refusal(401, "This change needs its own confirmation from this phone.", "proof_required");
  // A proof that is presented and wrong is written down and counted where it is checked.
  if (!(await context.operatorDevices.prove(session, operation.name, input, proof))) throw new ApiError(401, "That confirmation wasn't valid for this change. Confirm it again.", "proof_required");

  try {
    const value = await operation.run(context, input);
    await context.audit.write("change", actor, { operation: operation.name, target: target(input), detail: describeChange(operation.name, input) });
    return value;
  } catch (cause) {
    await context.audit.write("change", actor, { operation: operation.name, target: target(input), detail: `failed: ${cause instanceof Error ? cause.message : "unknown"}`.slice(0, 200) });
    throw cause;
  }
}

/**
 * Whether the caller's role on the team allows an operator operation. A read, and a change to the caller's
 * own place, are open to every role; a caller who isn't an operator is turned away by the operation itself.
 */
function roleAllows(operation: Operation, context: Context): boolean {
  if (!operation.operator || !operation.needs || operation.needs === "self" || !context.operator) return true;
  return context.can(operation.needs);
}

/**
 * The decision a change carried, in the request's own words: "paused", "hidden", an amount, or which alerts were
 * switched on. Never the whole input, and never a push token.
 */
function describeChange(operation: string, input: Record<string, unknown>): string | null {
  // Only for the operation that takes kinds, and has checked them: an extra field on another change can't put words here.
  if (operation === "operator_set_alerts") return Array.isArray(input.kinds) && input.kinds.length > 0 ? `alerts on: ${input.kinds.map(String).join(", ")}`.slice(0, 120) : "alerts off";
  if (operation === "operator_cancel_job") return "Job cancelled.";
  const value = input.status ?? input.outcome;
  if (typeof value === "string") return value.slice(0, 40);
  const said = [
    typeof input.amount_usd === "number" ? `$${input.amount_usd.toFixed(2)}` : null,
    typeof input.enabled === "boolean" ? (input.enabled ? "switched on" : "switched off") : null,
    typeof input.markup === "number" ? `markup ${input.markup}` : null,
    typeof input.plan_id === "string" ? `plan ${input.plan_id.slice(0, 80)}` : null,
  ].filter((part) => part !== null);
  return said.length > 0 ? said.join(", ") : null;
}
