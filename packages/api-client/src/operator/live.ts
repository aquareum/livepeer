import { EngineError } from "../live/engine";
import type { AccessKey, CostSummary, EngineHealth, EngineJob, IssuableKeyKind, KnownActor, Runner, TenantGrant } from "./types";

export interface OperatorEngine {
  url: string;
  /** Auditor key: every read. */
  reader?: string;
  /** Admin key: writes only. */
  admin?: string;
}

async function request<T>(engine: OperatorEngine, token: string | undefined, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const response = await fetch(new URL(path, engine.url), {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new EngineError(response.status, `Engine answered ${response.status} for ${method} ${path}`);
  // A write that returns nothing answers 204.
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** Reads use the reader token. Nothing here uses the admin token for a read. */
export const read = {
  health: (engine: OperatorEngine) => request<EngineHealth>(engine, undefined, "GET", "/readyz"),
  jobs: (engine: OperatorEngine, limit: number) => request<EngineJob[]>(engine, engine.reader, "GET", `/v1/jobs?limit=${limit}`),
  actors: (engine: OperatorEngine) => request<KnownActor[]>(engine, engine.reader, "GET", "/v1/clearinghouse/actors"),
  keys: (engine: OperatorEngine) => request<AccessKey[]>(engine, engine.reader, "GET", "/v1/keys"),
  key: (engine: OperatorEngine, keyId: string) => request<AccessKey>(engine, engine.reader, "GET", `/v1/keys/${encodeURIComponent(keyId)}`),
  /** The tenant's one grant. The route names no tenant: the engine answers for the tenant of the credential. */
  grant: (engine: OperatorEngine) => request<TenantGrant>(engine, engine.reader, "GET", "/v1/clearinghouse/grant"),
  costs: (engine: OperatorEngine, start: string, end: string) =>
    request<CostSummary>(engine, engine.reader, "GET", `/v1/costs/summary?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`),
  runners: (engine: OperatorEngine, app: string) => request<Runner[]>(engine, engine.reader, "GET", `/v1/runners?app=${encodeURIComponent(app)}`),
};

/**
 * The tenant these tokens belong to, read once per engine from its grant. Issuing a key has to name it,
 * and an instance is one tenant, so it is asked for and never configured.
 */
const tenants = new Map<string, Promise<string>>();
export function tenantOf(engine: OperatorEngine): Promise<string> {
  const known = tenants.get(engine.url);
  if (known) return known;
  const asked = read.grant(engine).then((grant) => grant.tenant_id);
  tenants.set(engine.url, asked);
  // A failed read is asked again next time, not remembered.
  asked.catch(() => tenants.delete(engine.url));
  return asked;
}

/** Writes use the admin token: a tenant admin's, which acts inside its own tenant and nowhere else. */
export const write = {
  /** A builder's key is issued at `/v1/keys`, which names the tenant. A read-only key is the tenant's own, at its own route. */
  issueKey: async (engine: OperatorEngine, input: { actor_id: string; label: string; kind: IssuableKeyKind }) =>
    input.kind === "auditor"
      ? request<{ key: AccessKey; token: string | null; replayed: boolean }>(engine, engine.admin, "POST", "/v1/clearinghouse/keys", { ...input, operation_ref: crypto.randomUUID() })
      : request<{ key: AccessKey; token: string | null; replayed: boolean }>(engine, engine.admin, "POST", "/v1/keys", {
          ...input,
          tenant_id: await tenantOf(engine),
          operation_ref: crypto.randomUUID(),
        }),
  /** Answers with nothing. Read the key back to see when it was revoked. */
  revokeKey: (engine: OperatorEngine, keyId: string) => request<void>(engine, engine.admin, "POST", `/v1/keys/${encodeURIComponent(keyId)}/revoke`),
  setAllocationStatus: (engine: OperatorEngine, actorId: string, status: "active" | "paused") =>
    request<unknown>(engine, engine.admin, "POST", `/v1/clearinghouse/actors/${encodeURIComponent(actorId)}/allocation/status`, { status }),
};
