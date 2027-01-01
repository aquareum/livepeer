// An instance's place on an engine that has none for it yet. `livepeer connect-engine` and the desktop app
// (apps/desktop) both make it here. Nothing here prints or keeps a token.
import { randomBytes } from "node:crypto";

/** One call to the engine. Never prints a token: an error says the route and the engine's own words. */
export async function engineCall(base, method, route, token, body) {
  let response;
  try {
    response = await fetch(new URL(route, base), {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    return { ok: false, status: 0, detail: `${method} ${route}: ${error.cause?.code ?? error.message}` };
  }
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (response.ok) return { ok: true, status: response.status, data };
  const said = data?.error ?? data?.detail ?? text.slice(0, 200);
  return { ok: false, status: response.status, detail: `${method} ${route} answered ${response.status}${said ? `: ${typeof said === "string" ? said : JSON.stringify(said)}` : ""}` };
}

/**
 * A tenant with its one grant of `amount` US dollars, the tenant admin key the instance writes with, and the auditor key it
 * reads with. `admin` is a clearinghouse admin's token. Safe to try again after it failed halfway.
 */
export async function placeOnEngine({ base, admin, name, amount }) {
  // The reference is the same every time, so a second try can't make a second tenant.
  const onboarded = await engineCall(base, "POST", "/v1/clearinghouse/tenants", admin, { name, amount: { amount, currency: "USD" }, operation_ref: "livepeer-instance-tenant" });
  if (!onboarded.ok) {
    const hint = onboarded.status === 403 ? ". The token must be a clearinghouse admin's" : onboarded.status === 404 ? ". The engine has no tenant desk: set LPB_BATTERIES_GRANTS_TOKEN for it (deploy/README.md)" : "";
    throw new Error(`the engine did not make the instance's tenant (${onboarded.detail})${hint}`);
  }
  const tenant = onboarded.data.tenant_id;

  // A repeated onboarding answers without the token, which is shown once, so a new key is issued.
  let tenantAdmin = onboarded.data.admin_key?.token ?? null;
  if (!tenantAdmin) {
    const again = await engineCall(base, "POST", `/v1/clearinghouse/tenants/${encodeURIComponent(tenant)}/keys`, admin, { kind: "tenant_admin", actor_id: "livepeer-instance", label: name, operation_ref: `livepeer-instance-admin-${randomBytes(6).toString("hex")}` });
    if (!again.ok || !again.data?.token) throw new Error(`the engine did not issue the instance's admin key (${again.detail ?? "no token in the answer"})`);
    tenantAdmin = again.data.token;
  }

  // The key the console reads with.
  const reader = await engineCall(base, "POST", "/v1/clearinghouse/keys", tenantAdmin, { kind: "auditor", actor_id: "livepeer-console", label: `${name} console`, operation_ref: `livepeer-instance-reader-${randomBytes(6).toString("hex")}` });
  if (!reader.ok || !reader.data?.token) throw new Error(`the engine did not issue the instance's reader key (${reader.detail ?? "no token in the answer"})`);
  return { tenant, tenantAdmin, reader: reader.data.token };
}
