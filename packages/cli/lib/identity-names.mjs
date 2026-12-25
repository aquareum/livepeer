/**
 * Letting the instance read people's names and emails from Keycloak, for the console's lists of people. The sign-in
 * client needs three things: a service account, the realm-management role `view-users` on it, and the optional
 * client scope `kc-admin-api`, which Keycloak's admin API has asked for since 26.8.2. A realm made from this
 * release's file has all three. One made earlier, or one that isn't the bundle's, is given them here.
 */

const TIMEOUT_MS = 10_000;

async function call(url, init = {}) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return null;
  }
}

const form = (values) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(values) });

/**
 * Whether the sign-in client can read people now, asked the way the app asks. `base` is where Keycloak is
 * reached from here, up to and not including `/realms`. Answers `{ ok, detail }`, never a secret.
 */
export async function namesReadable({ base, realm, clientId, clientSecret }) {
  const token = `${base}/realms/${encodeURIComponent(realm)}/protocol/openid-connect/token`;
  const grant = { grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret };
  let answer = await call(token, form({ ...grant, scope: "kc-admin-api" }));
  // A Keycloak from before 26.8.2 has no such scope, and its admin API needs none.
  if (answer?.status === 400) answer = await call(token, form(grant));
  if (!answer) return { ok: false, reason: "unreachable", detail: "Keycloak didn't answer" };
  if (!answer.ok) return { ok: false, reason: "refused", detail: "the sign-in client has no service account, or its secret is wrong" };
  const { access_token: bearer } = await answer.json();
  const users = await call(`${base}/admin/realms/${encodeURIComponent(realm)}/users?max=1&briefRepresentation=true`, { headers: { authorization: `Bearer ${bearer}` } });
  if (!users) return { ok: false, reason: "unreachable", detail: "Keycloak didn't answer" };
  if (users.ok) return { ok: true, detail: "read from sign-in (Keycloak)" };
  return { ok: false, reason: "refused", detail: `Keycloak refused the sign-in client (${users.status})` };
}

/**
 * Gives the sign-in client what it needs to read people, as a Keycloak admin. Changes only what is missing, so
 * it is safe to run on every setup. Answers `{ ok: true, changed: [...] }`, or `{ ok: false, reason, detail }`
 * where `reason` is `unreachable`, `admin_refused` (the admin's name or password isn't accepted, as when an
 * owner replaced the first admin with their own), `no_client` or `failed`.
 */
export async function grantNames({ base, realm, clientId, adminUser, adminPassword }) {
  const signIn = await call(`${base}/realms/master/protocol/openid-connect/token`, form({ grant_type: "password", client_id: "admin-cli", username: adminUser, password: adminPassword }));
  if (!signIn) return { ok: false, reason: "unreachable", detail: "Keycloak didn't answer" };
  if (!signIn.ok) return { ok: false, reason: "admin_refused", detail: "Keycloak didn't accept its admin's name and password" };
  const { access_token: bearer } = await signIn.json();
  const admin = `${base}/admin/realms/${encodeURIComponent(realm)}`;
  const headers = { authorization: `Bearer ${bearer}`, "content-type": "application/json" };
  const read = async (route) => {
    const answer = await call(`${admin}${route}`, { headers });
    if (!answer?.ok) throw new Error(`GET ${route.split("?")[0]} answered ${answer?.status ?? "nothing"}`);
    return answer.json();
  };
  const write = async (method, route, body) => {
    const answer = await call(`${admin}${route}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (!answer?.ok) throw new Error(`${method} ${route} answered ${answer?.status ?? "nothing"}`);
  };
  const changed = [];
  try {
    const [client] = await read(`/clients?clientId=${encodeURIComponent(clientId)}`);
    if (!client) return { ok: false, reason: "no_client", detail: `the realm "${realm}" has no client "${clientId}"` };
    if (!client.serviceAccountsEnabled) {
      await write("PUT", `/clients/${client.id}`, { ...client, serviceAccountsEnabled: true });
      changed.push("service account");
    }
    const account = await read(`/clients/${client.id}/service-account-user`);
    const [management] = await read("/clients?clientId=realm-management");
    const held = await read(`/users/${account.id}/role-mappings/clients/${management.id}`);
    if (!held.some((role) => role.name === "view-users")) {
      await write("POST", `/users/${account.id}/role-mappings/clients/${management.id}`, [await read(`/clients/${management.id}/roles/view-users`)]);
      changed.push("view-users");
    }
    // Absent from a Keycloak older than 26.8.2, which doesn't ask for it.
    const scope = (await read("/client-scopes")).find((entry) => entry.name === "kc-admin-api");
    if (scope && ![...(await read(`/clients/${client.id}/optional-client-scopes`)), ...(await read(`/clients/${client.id}/default-client-scopes`))].some((entry) => entry.name === "kc-admin-api")) {
      await write("PUT", `/clients/${client.id}/optional-client-scopes/${scope.id}`);
      changed.push("kc-admin-api");
    }
    return { ok: true, changed };
  } catch (error) {
    return { ok: false, reason: "failed", detail: error instanceof Error ? error.message : "unknown error", changed };
  }
}

/** The server and realm of a Keycloak issuer (`…/realms/{name}`). Null for any other issuer. */
export function keycloakIssuer(issuer) {
  const match = /^(https?:\/\/.+?)\/realms\/([^/]+)\/?$/.exec(String(issuer ?? "").trim());
  return match ? { base: match[1], realm: match[2] } : null;
}
