import type { Generation, GenerationRequest } from "../types";
import { GenerationRefused } from "./refusals";
import type { GenerationAccount } from "./store";

/**
 * The id of the generation an account started under a reference of its own (`isOperationRef`). The same
 * reference always gives the same id, so the record, and the engine's job named by it, can only be made once.
 * Two people that choose the same reference get different ids, in one workspace too.
 */
export async function referencedId(account: GenerationAccount, operationRef: string): Promise<string> {
  const owner = account.workspaceId && account.workspaceId !== account.userId ? ["workspace", account.workspaceId, account.userId] : ["person", account.userId];
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([...owner, operationRef])));
  return `gen_${[...new Uint8Array(digest)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/** A request as text that doesn't depend on the order its fields were written in, which the database doesn't keep. */
const written = (request: GenerationRequest): string => JSON.stringify(Object.entries(request).filter(([, value]) => value !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Refuses a reference that was used to ask for something else. */
export function mustBeSameRequest(made: Pick<Generation, "request">, request: GenerationRequest): void {
  if (written(made.request) !== written(request)) throw new GenerationRefused("operation_ref_conflict", "That operation_ref was already used for a different request. Nothing was started. Use a new one for a new request.");
}
