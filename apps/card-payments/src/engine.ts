/**
 * What this service asks of the engine: whose key a caller has, and to add to their funds or a customer's credit. Reworked from
 * PymtHouse's `m4-client.ts`, with its author's permission.
 */
import { decimalOfMicros, microsLeft, microsOfDecimal } from "./money";

export interface Tenant {
  id: string;
  name: string;
  /** What of its funds isn't given to anyone yet, which is all a customer's payment can be added from. */
  freeUsdMicros: bigint;
}

/** What came of asking for funds to be added. An answer nobody could read is `later`: the same reference adds it once. */
export type AddResult = { kind: "added" } | { kind: "later"; detail: string } | { kind: "refused"; detail: string };

/** One account's credit as it stands. */
export interface Credit {
  allocationId: string;
  label: string;
  state: "open" | "paused" | "revoked";
  leftUsdMicros: bigint;
  /** Whether another engine holds the key that pays for its jobs. That key is only given to the one that asks for the credit. */
  keptElsewhere: boolean;
}
/** What came of giving an account its credit anew. `other` is that it was given some by somebody else first. */
export type AllotResult = AddResult | { kind: "other" };

export interface Engine {
  /** Whose key this is, or null when it isn't a tenant's. */
  tenantOf(token: string): Promise<Tenant | null>;
  /** Whether this key may give a tenant's accounts credit: its admin's may, and one that only reads may not. */
  givesCredit(token: string): Promise<boolean>;
  addFunds(tenantId: string, amountUsdMicros: bigint, operationRef: string): Promise<AddResult>;
  /** Adds to one account's credit, out of its tenant's funds. */
  addCredit(tenantId: string, accountId: string, amountUsdMicros: bigint, operationRef: string): Promise<AddResult>;
  /** Null when the account has never had any. Throws `EngineUnreachable` when it isn't known. */
  creditOf(tenantId: string, accountId: string): Promise<Credit | null>;
  /** Ends an account's credit. What is left of it goes back to the tenant's funds. Safe to repeat. */
  endCredit(tenantId: string, accountId: string): Promise<AddResult>;
  /** Gives an account whose credit was ended this much, which may be none, so that it can be added to again. */
  allotCredit(tenantId: string, accountId: string, amountUsdMicros: bigint, label: string, operationRef: string): Promise<AllotResult>;
  pauseCredit(tenantId: string, accountId: string): Promise<AddResult>;
}

export class EngineUnreachable extends Error {}

/** The engine gives the clearinghouse 30 seconds to answer, so this waits longer than that for the engine. */
export const ADD_TIMEOUT_MS = 35_000;
const READ_TIMEOUT_MS = 8_000;
/** Refusals that mean "ask again shortly". */
const BUSY = new Set(["operation_in_progress", "provider_outcome_unknown"]);

/** Only giving an account its first credit is ever answered `other`. */
const settled = (result: AllotResult): AddResult => (result.kind === "other" ? { kind: "refused", detail: "The engine answered 409 (already_allotted)" } : result);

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

  const write = async (path: string, body?: unknown, adds = false): Promise<AllotResult> => {
    let response: Response;
    try {
      response = await ask(new URL(path, privateUrl), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: "error",
        signal: AbortSignal.timeout(ADD_TIMEOUT_MS),
      });
    } catch {
      return { kind: "later", detail: "The engine didn't answer" };
    }
    if (response.ok) {
      // An account whose credit was ended meanwhile is answered for as ended, and nothing was added to it.
      const ended = adds && ((await response.json().catch(() => null)) as { status?: unknown } | null)?.status === "revoked";
      return ended ? { kind: "refused", detail: "The account's credit was ended before this was added" } : { kind: "added" };
    }
    const { code, detail: said } = ((await response.json().catch(() => null)) ?? {}) as { code?: unknown; detail?: unknown };
    const detail = `The engine answered ${response.status}${typeof code === "string" ? ` (${code.slice(0, 80)})` : ""}`;
    // The tenant's funds were given to someone else since this customer was let pay. It is added once there are more.
    if (response.status === 409 && text(said).includes("insufficient unallocated grant balance")) return { kind: "later", detail: "The tenant's funds don't cover it yet" };
    if (code === "already_allotted") return { kind: "other" };
    // A key the engine refuses is this service's own setting, which someone mends, and then the payment goes through.
    const later = response.status >= 500 || [401, 403, 408, 429].includes(response.status) || (typeof code === "string" && BUSY.has(code));
    return { kind: later ? "later" : "refused", detail };
  };
  const amountOf = (micros: bigint) => ({ amount: decimalOfMicros(micros), currency: "USD" });
  const add = async (path: string, amountUsdMicros: bigint, operationRef: string): Promise<AddResult> => settled(await write(path, { amount: amountOf(amountUsdMicros), operation_ref: operationRef }, true));
  const allocationPath = (tenantId: string, accountId: string) => `${tenantPath(tenantId)}/actors/${encodeURIComponent(accountId)}/allocation`;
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
    addCredit: (tenantId, accountId, amount, ref) => add(`${allocationPath(tenantId, accountId)}/top-up`, amount, ref),
    async creditOf(tenantId, accountId) {
      let response: Response;
      try {
        response = await ask(new URL(allocationPath(tenantId, accountId), privateUrl), { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
      } catch {
        throw new EngineUnreachable("The engine didn't answer");
      }
      if (response.status === 404) return null;
      const read = response.ok ? ((await response.json().catch(() => null)) as { allocation_id?: unknown; label?: unknown; status?: unknown; credential_custody?: unknown; allowance?: { status?: unknown; available?: { amount?: unknown; currency?: unknown } | null } | null } | null) : null;
      if (!read) throw new EngineUnreachable(`The engine answered ${response.status}`);
      const allocationId = text(read.allocation_id);
      const status = read.status === "revoked" ? "revoked" : (read.allowance?.status ?? null);
      const left = read.allowance?.available?.currency === "USD" ? microsLeft(read.allowance.available.amount) : null;
      if (!allocationId || status === null || (left === null && status !== "revoked")) throw new EngineUnreachable("The engine couldn't say what the account has left");
      return { allocationId, label: text(read.label), state: status === "revoked" || status === "paused" ? status : "open", leftUsdMicros: left ?? 0n, keptElsewhere: read.credential_custody === "work_engine" };
    },
    endCredit: async (tenantId, accountId) => settled(await write(`${allocationPath(tenantId, accountId)}/revoke`)),
    allotCredit: (tenantId, accountId, amount, label, ref) => write(allocationPath(tenantId, accountId), { amount: amountOf(amount), label, operation_ref: ref }),
    pauseCredit: async (tenantId, accountId) => settled(await write(`${allocationPath(tenantId, accountId)}/status`, { status: "paused" })),
  };
}
