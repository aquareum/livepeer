import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { grantNames, keycloakIssuer, namesReadable } from "../lib/identity-names.mjs";

const at = { base: "http://kc.test/identity", realm: "livepeer", clientId: "livepeer" };
const admin = { adminUser: "admin", adminPassword: "pw" };
const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});

/** A Keycloak with one sign-in client, as a realm made by an earlier release has it, or as `state` says. */
function keycloak(state = {}) {
  const kc = { serviceAccount: false, roles: [], optional: ["address"], hasScope: true, redirectUris: ["https://app.test/auth/callback"], writes: [], ...state };
  const json = (body, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
  globalThis.fetch = async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    const method = init.method ?? "GET";
    const body = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : init.body ? JSON.parse(init.body) : null;
    if (pathname.endsWith("/realms/master/protocol/openid-connect/token")) return body.password === "pw" ? json({ access_token: "admin-token" }) : json({}, 401);
    if (pathname.endsWith("/realms/livepeer/protocol/openid-connect/token")) {
      if (body.scope && !kc.hasScope) return json({ error: "invalid_scope" }, 400);
      if (body.scope && !kc.optional.includes("kc-admin-api")) return json({ error: "invalid_scope" }, 400);
      if (!kc.serviceAccount || body.client_secret !== "secret") return json({}, 401);
      return json({ access_token: body.scope ? "scoped" : "plain" });
    }
    const bearer = new Headers(init.headers).get("authorization");
    const route = pathname.replace("/identity/admin/realms/livepeer", "");
    if (route === "/users" && bearer !== "Bearer admin-token") return kc.roles.includes("view-users") && (bearer === "Bearer scoped" || !kc.hasScope) ? json([{ id: "u" }]) : json({}, bearer === "Bearer plain" ? 401 : 403);
    assert.equal(bearer, "Bearer admin-token");
    if (method !== "GET") kc.writes.push(`${method} ${route}`);
    if (route === "/clients" && searchParams.get("clientId") === "livepeer") return json([{ id: "c1", clientId: "livepeer", serviceAccountsEnabled: kc.serviceAccount, redirectUris: kc.redirectUris }]);
    if (route === "/clients" && searchParams.get("clientId") === "realm-management") return json([{ id: "rm" }]);
    if (route === "/clients") return json([]);
    if (route === "/clients/c1" && method === "PUT") {
      // The whole client is written back, so nothing else about it is lost.
      assert.deepEqual(body.redirectUris, kc.redirectUris);
      kc.serviceAccount = body.serviceAccountsEnabled;
      return json(null, 204);
    }
    if (route === "/clients/c1/service-account-user") return kc.serviceAccount ? json({ id: "sa" }) : json({}, 400);
    if (route === "/users/sa/role-mappings/clients/rm" && method === "GET") return json(kc.roles.map((name) => ({ name })));
    if (route === "/users/sa/role-mappings/clients/rm") {
      kc.roles.push(...body.map((role) => role.name));
      return json(null, 204);
    }
    if (route === "/clients/rm/roles/view-users") return json({ id: "r1", name: "view-users" });
    if (route === "/client-scopes") return json([{ id: "s0", name: "address" }, ...(kc.hasScope ? [{ id: "s1", name: "kc-admin-api" }] : [])]);
    if (route === "/clients/c1/optional-client-scopes") return json(kc.optional.map((name) => ({ name })));
    if (route === "/clients/c1/default-client-scopes") return json([{ name: "profile" }]);
    if (route === "/clients/c1/optional-client-scopes/s1" && method === "PUT") {
      kc.optional.push("kc-admin-api");
      return json(null, 204);
    }
    return json({}, 404);
  };
  return kc;
}

test("a realm from an earlier release is given what it lacks, once", async () => {
  const kc = keycloak();
  assert.equal((await namesReadable({ ...at, clientSecret: "secret" })).ok, false);
  assert.deepEqual(await grantNames({ ...at, ...admin }), { ok: true, changed: ["service account", "view-users", "kc-admin-api"] });
  assert.deepEqual(await namesReadable({ ...at, clientSecret: "secret" }), { ok: true, detail: "read from sign-in (Keycloak)" });
  const written = kc.writes.length;
  assert.deepEqual(await grantNames({ ...at, ...admin }), { ok: true, changed: [] });
  assert.equal(kc.writes.length, written);
});

test("a realm from this release is left as it is", async () => {
  const kc = keycloak({ serviceAccount: true, roles: ["view-users"], optional: ["kc-admin-api"] });
  assert.deepEqual(await grantNames({ ...at, ...admin }), { ok: true, changed: [] });
  assert.deepEqual(kc.writes, []);
});

test("only what is missing is added", async () => {
  keycloak({ serviceAccount: true, roles: ["view-users"] });
  assert.deepEqual(await grantNames({ ...at, ...admin }), { ok: true, changed: ["kc-admin-api"] });
});

test("a Keycloak from before the admin scope is granted and read without it", async () => {
  keycloak({ hasScope: false });
  assert.deepEqual(await grantNames({ ...at, ...admin }), { ok: true, changed: ["service account", "view-users"] });
  assert.equal((await namesReadable({ ...at, clientSecret: "secret" })).ok, true);
});

test("says why it couldn't, and changes nothing", async () => {
  const kc = keycloak();
  assert.equal((await grantNames({ ...at, adminUser: "admin", adminPassword: "wrong" })).reason, "admin_refused");
  assert.equal((await grantNames({ ...at, clientId: "other", ...admin })).reason, "no_client");
  assert.deepEqual(kc.writes, []);
  globalThis.fetch = async () => {
    throw new TypeError("fetch failed");
  };
  assert.equal((await grantNames({ ...at, ...admin })).reason, "unreachable");
  assert.equal((await namesReadable({ ...at, clientSecret: "secret" })).reason, "unreachable");
});

test("knows a Keycloak issuer, and no other", () => {
  assert.deepEqual(keycloakIssuer("https://a.test/identity/realms/livepeer/"), { base: "https://a.test/identity", realm: "livepeer" });
  assert.equal(keycloakIssuer("https://accounts.google.com"), null);
  assert.equal(keycloakIssuer(undefined), null);
});
