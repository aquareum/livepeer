/**
 * What this service asks of the engine: whose key a caller has, and to add to their funds or a customer's credit. Reworked from
 * PymtHouse's `m4-client.ts`, with its author's permission.
 */
import { decimalOfMicros, microsOfDecimal } from "./money";

export interface Tenant {
  id: string;
  name: string;
  /** What of its funds isn't given to anyone yet, which is all a customer's payment can be added from. */
  freeUsdMicros: bigint;
}

/** What came of asking for funds to be added. An answer nobody could read is `later`: the same reference adds it once. */
export type AddResult = { kind: "added" } | { kind: "later"; detail: string } | { kind: "refused"; detail: string };

export interface Engine {
  /** Whose key this is, or null when it isn't a tenant's. */
  tenantOf(token: string): Promise<Tenant | null>;
  /** Whether this key may give a tenant's accounts credit: its admin's may, and one that only reads may not. */
  givesCredit(token: string): Promise<boolean>;
  addFunds(tenantId: string, amountUsdMicros: bigint, operationRef: string): Promise<AddResult>;
  /** Adds to one account's credit, out of its tenant's funds. */
  addCredit(tenantId: string, accountId: string, amountUsdMicros: bigint, operationRef: string): Promise<AddResult>;
}

export class EngineUnreachable extends Error {}

/** The engine gives the clearinghouse 30 seconds to answer, so this waits longer than that for the engine. */
export const ADD_TIMEOUT_MS = 35_000;
const READ_TIMEOUT_MS = 8_000;
/** Refusals that mean "ask again shortly". */
const BUSY = new Set(["operation_in_progress", "provider_outcome_unknown"]);

const text = (value: unknown): string => (typeof value === "string" ? value : "");

export function createEngine({ url, privateUrl, token, fetch: ask = fetch }: { url: string; privateUrl: string; token: string; fetch?: typeof fetch }): Engine {
  /** What a caller's own key opens, or null when it doesn't open that. */
  const readAs = async (key: string, path: string): Promise<Record<string, unknown> | null> => {
    let response: Response;
    try {
      response = await ask(new URL(path, url), { headers: { Authorization: `Bearer ${key}` }, redirect: "error", signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
    } catch {
      throw new EngineUnreachable("The engine didn't answer");
    }
    if (response.status === 401 || response.status === 403) return null;
    const body = response.ok ? ((await response.json().catch(() => null)) as Record<string, unknown> | null) : null;
    if (!body) throw new EngineUnreachable(`The engine answered ${response.status}`);
    return body;
  };

  const add = async (path: string, amountUsdMicros: bigint, operationRef: string): Promise<AddResult> => {
    let response: Response;
    try {
      response = await ask(new URL(path, privateUrl), {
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
    const { code, detail: said } = ((await response.json().catch(() => null)) ?? {}) as { code?: unknown; detail?: unknown };
    const detail = `The engine answered ${response.status}${typeof code === "string" ? ` (${code.slice(0, 80)})` : ""}`;
    // The tenant's funds were given to someone else since this customer was let pay. It is added once there are more.
    if (response.status === 409 && text(said).includes("insufficient unallocated grant balance")) return { kind: "later", detail: "The tenant's funds don't cover it yet" };
    // A key the engine refuses is this service's own setting, which someone mends, and then the payment goes through.
    const later = response.status >= 500 || [401, 403, 408, 429].includes(response.status) || (typeof code === "string" && BUSY.has(code));
    return { kind: later ? "later" : "refused", detail };
  };
  const tenantPath = (tenantId: string) => `/v1/clearinghouse/tenants/${encodeURIComponent(tenantId)}`;

  return {
    async tenantOf(key) {
      const grant = await readAs(key, "/v1/clearinghouse/grant");
      if (!grant) return null;
      const id = text(grant.tenant_id);
      if (!id) throw new EngineUnreachable("The engine answered without a tenant");
      const free = grant.unallocated as { amount?: unknown; currency?: unknown } | undefined;
      return { id, name: text(grant.name), freeUsdMicros: (free?.currency === "USD" ? microsOfDecimal(text(free.amount).replace(/(\.\d{6})\d+$/, "$1")) : null) ?? 0n };
    },
    givesCredit: async (key) => (await readAs(key, "/v1/me"))?.kind === "tenant_admin",
    addFunds: (tenantId, amount, ref) => add(`${tenantPath(tenantId)}/grant/top-up`, amount, ref),
    addCredit: (tenantId, accountId, amount, ref) => add(`${tenantPath(tenantId)}/actors/${encodeURIComponent(accountId)}/allocation/top-up`, amount, ref),
  };
}
