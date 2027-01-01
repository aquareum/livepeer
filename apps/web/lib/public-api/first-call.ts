import { MAX_REFUSED_WORDS, tellsMore, type CapabilityRun, type FirstCall, type Generation } from "@livepeer/api-client";

import { noteFirstCall } from "../api-keys";
import { failureOf } from "./failure";
import type { Context, Operation } from "./operations";

/** What makes something, and so says what a key was for. Anything else only shows that it works. */
const MAKES: ReadonlySet<string> = new Set(["create_generation", "run_capability"]);

/**
 * Runs an operation for a caller, and while the caller is a key that was just made, notes what came of it: that is how
 * whoever made the key sees it work, or sees why it didn't (`docs/api-keys.md`, section 18). The answer is the same either way.
 */
export async function notingFirstCall(operation: Operation, { newKey }: Pick<Context, "newKey">, input: Record<string, unknown>, run: () => Promise<unknown>): Promise<unknown> {
  if (!newKey) return run();
  const { id, firstCall: known } = newKey;
  const app = MAKES.has(operation.name) && typeof input.app === "string" ? input.app.slice(0, 200) : null;
  const note = async (credits: number | null, refused: string | null) => {
    const call: FirstCall = { at: new Date().toISOString(), app, credits_charged: credits, refused };
    // It is for someone to look at, so a call never fails for it.
    if (tellsMore(call, known)) await noteFirstCall(id, call).catch((cause: unknown) => console.error(`[keys] a first call wasn't noted: ${cause instanceof Error ? cause.message : "unknown"}`));
  };
  try {
    const answer = await run();
    await note(app === null ? null : (answer as Generation | CapabilityRun).credits_charged, null);
    return answer;
  } catch (cause) {
    if (app !== null) await note(null, failureOf(cause).message.slice(0, MAX_REFUSED_WORDS));
    throw cause;
  }
}
