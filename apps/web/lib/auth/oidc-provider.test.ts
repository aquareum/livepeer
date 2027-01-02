import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { oidcProvider } from "./oidc-provider";
import type { SignInChange } from "./types";

const ISSUER = "https://id.example.test";
const idToken = (claims: Record<string, unknown>) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A provider that answers discovery, then the token and userinfo requests as told. */
function provider(token: Response, userinfo: Response) {
  const asked: { url: string; body: string; authorization: string | null }[] = [];
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    asked.push({ url, body: String(init?.body ?? ""), authorization: new Headers(init?.headers).get("authorization") });
    if (url.endsWith("/.well-known/openid-configuration")) return answer({ authorization_endpoint: `${ISSUER}/auth`, token_endpoint: `${ISSUER}/token`, userinfo_endpoint: `${ISSUER}/me` });
    return url.endsWith("/token") ? token : userinfo;
  });
  return asked;
}

const exchange = () => oidcProvider({ issuer: ISSUER, clientId: "web_test", clientSecret: "a-client-secret" }).exchange({ code: "the-code", redirectUri: "https://app.example.test/auth/callback", codeVerifier: "the-verifier" });

afterEach(() => vi.unstubAllGlobals());

describe("who an OIDC sign-in says signed in", () => {
  it("is read from userinfo, with the sign-in time from the ID token", async () => {
    const asked = provider(answer({ access_token: "at", id_token: idToken({ sub: "u1", auth_time: 1_795_000_000 }) }), answer({ sub: "u1", name: "Ola Nowak", email: "ola@example.test" }));
    expect(await exchange()).toEqual({ identity: { userId: "u1", name: "Ola Nowak", email: "ola@example.test", role: "user" }, emailVerified: false, authenticatedAt: 1_795_000_000 });
    expect(asked[1]!.body).toContain("client_secret=a-client-secret");
    expect(asked[2]).toMatchObject({ url: `${ISSUER}/me`, authorization: "Bearer at" });
  });

  it("is read from the ID token when the provider refuses its access token at userinfo", async () => {
    provider(answer({ access_token: "a-token-for-the-providers-own-api", id_token: idToken({ sub: "u1", name: "Ola Nowak", email: "ola@example.test", roles: ["operator"] }) }), answer({ error: "invalid_token" }, 401));
    expect(await exchange()).toEqual({ identity: { userId: "u1", name: "Ola Nowak", email: "ola@example.test", role: "operator" }, emailVerified: false, authenticatedAt: null });
  });

  it("takes userinfo's word where both speak, and names someone by their id when neither gives a name", async () => {
    provider(answer({ access_token: "at", id_token: idToken({ sub: "u1", name: "An old name" }) }), answer({ sub: "u1", name: "Ola Nowak", groups: ["operator"] }));
    expect((await exchange()).identity).toEqual({ userId: "u1", name: "Ola Nowak", email: null, role: "operator" });
    provider(answer({ access_token: "at", id_token: idToken({ sub: "u2" }) }), answer({ error: "invalid_token" }, 401));
    expect((await exchange()).identity).toEqual({ userId: "u2", name: "u2", email: null, role: "user" });
  });

  it("says an address is theirs only where the provider does", async () => {
    const says = async (email_verified?: unknown) => {
      provider(answer({ access_token: "at", id_token: idToken({ sub: "u1" }) }), answer({ sub: "u1", email: "ola@example.test", ...(email_verified === undefined ? {} : { email_verified }) }));
      return (await exchange()).emailVerified;
    };
    expect([await says(true), await says("true"), await says(false), await says("false"), await says()]).toEqual([true, true, false, false, false]);
  });

  it("ignores a userinfo answer about somebody else", async () => {
    provider(answer({ access_token: "at", id_token: idToken({ sub: "u1", name: "Ola Nowak" }) }), answer({ sub: "someone-else", name: "Mallory", roles: ["operator"] }));
    expect((await exchange()).identity).toEqual({ userId: "u1", name: "Ola Nowak", email: null, role: "user" });
  });

  it("fails, saying which step and the provider's error code, when the code or the client is refused", async () => {
    provider(answer({ error: "invalid_client", error_description: "client authentication failed" }, 401), answer({}));
    await expect(exchange()).rejects.toThrow("OIDC token exchange failed with 401 (invalid_client)");
    // Nothing a provider puts in a description, or anything that isn't an error code, reaches the message.
    provider(answer({ error: "a secret: xyz", error_description: "the secret was a-client-secret" }, 400), answer({}));
    await expect(exchange()).rejects.toThrow(/^OIDC token exchange failed with 400$/);
  });

  it("fails when nothing says who signed in", async () => {
    provider(answer({ access_token: "at" }), answer({ error: "invalid_token" }, 401));
    await expect(exchange()).rejects.toThrow("OIDC userinfo failed with 401 (invalid_token)");
    provider(answer({ access_token: "at" }), answer({ name: "Nobody in particular" }));
    await expect(exchange()).rejects.toThrow("no sub in the ID token or userinfo");
  });

  it("finds an operator where the instance says the provider keeps roles", async () => {
    const signIn = (operatorClaim: { path: string; value?: string }, claims: Record<string, unknown>) => {
      provider(answer({ access_token: "at", id_token: idToken({ sub: "u1", ...claims }) }), answer({ error: "invalid_token" }, 401));
      return oidcProvider({ issuer: ISSUER, clientId: "web_test", operatorClaim }).exchange({ code: "c", redirectUri: "https://app.example.test/auth/callback", codeVerifier: "v" }).then((result) => result.identity.role);
    };
    // Keycloak's realm roles, one object down.
    expect(await signIn({ path: "realm_access.roles" }, { realm_access: { roles: ["offline_access", "operator"] } })).toBe("operator");
    expect(await signIn({ path: "realm_access.roles" }, { realm_access: { roles: ["builder"] } })).toBe("user");
    // A namespaced claim, whose name has dots of its own, and a role under another name.
    expect(await signIn({ path: "https://example.com/roles", value: "admin" }, { "https://example.com/roles": ["admin"] })).toBe("operator");
    // One role given as a string.
    expect(await signIn({ path: "role", value: "staff" }, { role: "staff" })).toBe("operator");
    // A named claim is the only one read: the defaults no longer count.
    expect(await signIn({ path: "realm_access.roles" }, { roles: ["operator"], groups: ["operator"] })).toBe("user");
    expect(await signIn({ path: "realm_access.roles" }, { realm_access: "operator" })).toBe("user");
    expect(await signIn({ path: "toString" }, {})).toBe("user");
  });

  it("tells the provider which theme the person is looking at, and nothing when it isn't known", async () => {
    provider(answer({}), answer({}));
    const signIn = oidcProvider({ issuer: ISSUER, clientId: "web_test" });
    const base = { redirectUri: "https://app.example.test/auth/callback", state: "s", codeVerifier: "v", method: "email" as const };
    expect(new URL(await signIn.authorizationUrl({ ...base, theme: "light" })).searchParams.get("ui_theme")).toBe("light");
    expect(new URL(await signIn.authorizationUrl(base)).searchParams.has("ui_theme")).toBe(false);
    expect(new URL(await signIn.authorizationUrl({ ...base, app: "Livepeer Studio" })).searchParams.get("ui_app")).toBe("Livepeer Studio");
    expect(new URL(await signIn.authorizationUrl(base)).searchParams.has("ui_app")).toBe(false);
  });

  it("names the method picked on the app's page, and none when the provider's own page is where it is picked", async () => {
    provider(answer({}), answer({}));
    const base = { redirectUri: "https://app.example.test/auth/callback", state: "s", codeVerifier: "v" };
    const signIn = oidcProvider({ issuer: ISSUER, clientId: "web_test", methodParam: "kc_idp_hint" });
    expect(new URL(await signIn.authorizationUrl({ ...base, method: "google" })).searchParams.get("kc_idp_hint")).toBe("google");
    expect(new URL(await signIn.authorizationUrl(base)).searchParams.has("kc_idp_hint")).toBe(false);
  });

  it("asks for a new sign-in from the person already signed in, by name, when they confirm before a change", async () => {
    provider(answer({}), answer({}));
    const base = { redirectUri: "https://app.example.test/auth/callback", state: "s", codeVerifier: "v" };
    const signIn = oidcProvider({ issuer: ISSUER, clientId: "web_test" });
    const asked = new URL(await signIn.authorizationUrl({ ...base, fresh: true, confirming: "sam@example.test" })).searchParams;
    expect([asked.get("prompt"), asked.get("max_age"), asked.get("login_hint")]).toEqual(["login", "0", "sam@example.test"]);
    const plain = new URL(await signIn.authorizationUrl(base)).searchParams;
    expect([plain.has("prompt"), plain.has("max_age"), plain.has("login_hint")]).toEqual([false, false, false]);
  });

  it("asks Keycloak, by its own names, for a change to how someone signs in", async () => {
    provider(answer({}), answer({}));
    const signIn = oidcProvider({ issuer: ISSUER, clientId: "web_test" });
    const action = async (change?: SignInChange) => new URL(await signIn.authorizationUrl({ redirectUri: "https://app.example.test/auth/callback", state: "s", codeVerifier: "v", ...(change ? { change } : {}) })).searchParams.get("kc_action");
    expect(await action({ kind: "add_passkey" })).toBe("webauthn-register-passwordless");
    expect(await action({ kind: "remove_passkey", id: "cred-1" })).toBe("delete_credential:cred-1");
    expect(await action({ kind: "change_password" })).toBe("UPDATE_PASSWORD");
    expect(await action()).toBeNull();
  });
});
