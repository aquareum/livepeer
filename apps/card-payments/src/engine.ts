/**
 * The two things this service asks of the engine: whose key a caller has, and to add to their funds. Reworked from
 * PymtHouse's `m4-client.ts`, with its author's permission.
 */
import { decimalOfMicros } from "./money";

export interface Tenant {
  id: string;
  name: string;
}

/** What came of asking for funds to be added. An answer nobody could read is `later`: the same reference adds it once. */
export type AddResult = { kind: "added" } | { kind: "later"; detail: string } | { kind: "refused"; detail: string };

export interface Engine {
  /** Whose key this is, or null when it isn't a tenant's. */
  tenantOf(token: string): Promise<Tenant | null>;
  addFunds(tenantId: string, amountUsdMicros: bigint, operationRef: string): Promise<AddResult>;
}

export class EngineUnreachable extends Error {}

/** The engine gives the clearinghouse 30 seconds to answer, so this waits longer than that for the engine. */
export const ADD_TIMEOUT_MS = 35_000;
const READ_TIMEOUT_MS = 8_000;
/** Refusals that mean "ask again shortly". */
const BUSY = new Set(["operation_in_progress", "provider_outcome_unknown"]);

export function createEngine({ url, privateUrl, token, fetch: ask = fetch }: { url: string; privateUrl: string; token: string; fetch?: typeof fetch }): Engine {
  return {
    async tenantOf(key) {
      let response: Response;
      try {
        response = await ask(new URL("/v1/clearinghouse/grant", url), { headers: { Authorization: `Bearer ${key}` }, redirect: "error", signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
      } catch {
        throw new EngineUnreachable("The engine didn't answer");
      }
      if (response.status === 401 || response.status === 403) return null;
      const body = response.ok ? ((await response.json().catch(() => null)) as { tenant_id?: unknown; name?: unknown } | null) : null;
      if (typeof body?.tenant_id !== "string" || !body.tenant_id) throw new EngineUnreachable(`The engine answered ${response.status}`);
      return { id: body.tenant_id, name: typeof body.name === "string" ? body.name : "" };
    },

    async addFunds(tenantId, amountUsdMicros, operationRef) {
      let response: Response;
      try {
        response = await ask(new URL(`/v1/clearinghouse/tenants/${encodeURIComponent(tenantId)}/grant/top-up`, privateUrl), {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ amount: { amount: decimalOfMicros(amountUsdMicros), currency: "USD" }, operation_ref: operationRef }),
          redirect: "error",
          signal: AbortSignal.timeout(ADD_TIMEOUT_MS),
        });
      } catch {
        return { kind: "later", detail: "The engine didn't answer" };
      }
      if (response.ok) return { kind: "added" };
      const { code } = ((await response.json().catch(() => null)) ?? {}) as { code?: unknown };
      const detail = `The engine answered ${response.status}${typeof code === "string" ? ` (${code.slice(0, 80)})` : ""}`;
      // A key the engine refuses is this service's own setting, which someone mends, and then the payment goes through.
      const later = response.status >= 500 || [401, 403, 408, 429].includes(response.status) || (typeof code === "string" && BUSY.has(code));
      return { kind: later ? "later" : "refused", detail };
    },
  };
}
