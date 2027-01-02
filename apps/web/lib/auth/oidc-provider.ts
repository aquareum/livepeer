import "server-only";

import { createHash } from "node:crypto";

import type { AuthProvider, Identity, SignInChange } from "./types";

interface Discovery {
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint: string;
}

export interface OidcOptions {
  issuer: string;
  clientId: string;
  clientSecret?: string;
  /**
   * Where the provider says someone is an operator: the claim that holds their roles, and the role that
   * means operator. Without it, a top-level `roles` or `groups` array containing `operator`.
   */
  operatorClaim?: { path: string; value?: string };
  /** Authorization parameter naming the chosen method, e.g. "connection" or "kc_idp_hint". */
  methodParam?: string;
}

/**
 * A provider's answer, or an error that says which step failed and the provider's own error code. The code
 * is one of a fixed few (`invalid_client`, `invalid_grant`…) and holds nothing secret, so it can be logged.
 */
async function json<T>(response: Response, what: string): Promise<T> {
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
    const code = typeof body?.error === "string" && /^[a-z_]{1,40}$/.test(body.error) ? ` (${body.error})` : "";
    throw new Error(`OIDC ${what} failed with ${response.status}${code}`);
  }
  return (await response.json()) as T;
}

/**
 * The ID token's claims. The token came straight from the provider's token endpoint over TLS, in exchange
 * for our own code and verifier, so its claims are read without checking its signature (OpenID Connect
 * Core 3.1.3.7). Empty when there is no token or it can't be read.
 */
function idTokenClaims(idToken: string | undefined): Record<string, unknown> {
  try {
    const claims: unknown = JSON.parse(Buffer.from(idToken?.split(".")[1] ?? "", "base64url").toString("utf8"));
    return claims && typeof claims === "object" && !Array.isArray(claims) ? (claims as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * The claim a path names. A claim whose own name is the whole path wins, since a namespaced name such as
 * `https://example.com/roles` has dots in it; otherwise each dot goes one object down, as in
 * `realm_access.roles`.
 */
function claimAt(claims: Record<string, unknown>, path: string): unknown {
  if (Object.hasOwn(claims, path)) return claims[path];
  let value: unknown = claims;
  for (const key of path.split(".")) {
    if (!value || typeof value !== "object" || Array.isArray(value) || !Object.hasOwn(value, key)) return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

/** Whether the claims call this person an operator. A role list is an array of strings, or one string. */
function saysOperator(claims: Record<string, unknown>, operatorClaim: OidcOptions["operatorClaim"]): boolean {
  const found = operatorClaim ? [claimAt(claims, operatorClaim.path)] : [claims.roles, claims.groups];
  const roles = found.flatMap((value) => (Array.isArray(value) ? value : typeof value === "string" ? [value] : []));
  return roles.includes(operatorClaim?.value ?? "operator");
}

/** What Keycloak calls each change someone can make to how they sign in (its "application initiated actions"). */
function keycloakAction(change: SignInChange): string {
  switch (change.kind) {
    case "add_passkey":
      return "webauthn-register-passwordless";
    case "remove_passkey":
      return `delete_credential:${change.id}`;
    case "change_password":
      return "UPDATE_PASSWORD";
  }
}

/** Authorization-code flow with PKCE against any OpenID Connect issuer. */
export function oidcProvider(options: OidcOptions): AuthProvider {
  let discovery: Promise<Discovery> | null = null;
  const discover = () =>
    (discovery ??= fetch(new URL(".well-known/openid-configuration", options.issuer.replace(/\/?$/, "/"))).then((r) =>
      json<Discovery>(r, "discovery"),
    ));

  return {
    id: "oidc",
    async authorizationUrl({ redirectUri, state, codeVerifier, method, email, fresh, confirming, change, theme, app }) {
      const { authorization_endpoint } = await discover();
      const url = new URL(authorization_endpoint);
      url.search = new URLSearchParams({
        response_type: "code",
        client_id: options.clientId,
        redirect_uri: redirectUri,
        scope: "openid profile email",
        state,
        code_challenge: createHash("sha256").update(codeVerifier).digest("base64url"),
        code_challenge_method: "S256",
        // Tell the provider what was picked, so it can skip its own chooser.
        ...(method ? { [options.methodParam ?? "connection"]: method } : {}),
        ...(email ?? confirming ? { login_hint: email ?? confirming } : {}),
        // A sign-in that must be new: the provider asks again even when it has a session for this browser.
        ...(fresh ? { prompt: "login", max_age: "0" } : {}),
        ...(change ? { kc_action: keycloakAction(change) } : {}),
        // The bundle's own sign-in pages read this and match the app (packages/identity). Others ignore it.
        ...(theme ? { ui_theme: theme } : {}),
        ...(app ? { ui_app: app } : {}),
      }).toString();
      return url.toString();
    },
    async exchange({ code, redirectUri, codeVerifier }) {
      const { token_endpoint, userinfo_endpoint } = await discover();
      const tokens = await json<{ access_token: string; id_token?: string }>(
        await fetch(token_endpoint, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: redirectUri,
            client_id: options.clientId,
            code_verifier: codeVerifier,
            ...(options.clientSecret ? { client_secret: options.clientSecret } : {}),
          }),
        }),
        "token exchange",
      );
      // Who signed in is said twice: in the ID token, and by the userinfo endpoint. Userinfo is asked because
      // some providers keep the name and email there, and it wins where both speak. It is not required: a
      // provider whose access token is meant for an API of its own refuses it at userinfo, and its ID token
      // then says all there is.
      const fromToken = idTokenClaims(tokens.id_token);
      let fromUserinfo: Record<string, unknown> = {};
      let userinfoError: unknown = null;
      try {
        fromUserinfo = await json<Record<string, unknown>>(await fetch(userinfo_endpoint, { headers: { authorization: `Bearer ${tokens.access_token}` } }), "userinfo");
      } catch (error) {
        userinfoError = error;
      }
      // The two must be about one person (OpenID Connect Core 5.3.2), or userinfo's answer is not used.
      const claims = typeof fromToken.sub === "string" && typeof fromUserinfo.sub === "string" && fromToken.sub !== fromUserinfo.sub ? fromToken : { ...fromToken, ...fromUserinfo };
      if (typeof claims.sub !== "string" || !claims.sub) throw userinfoError instanceof Error ? userinfoError : new Error("OIDC sign-in named nobody: no sub in the ID token or userinfo");
      const identity: Identity = {
        userId: String(claims.sub),
        name: String(claims.name ?? claims.preferred_username ?? claims.email ?? claims.sub),
        email: typeof claims.email === "string" ? claims.email : null,
        role: saysOperator(claims, options.operatorClaim) ? "operator" : "user",
      };
      const signedInAt = fromToken.auth_time;
      // Some providers send it as text.
      const emailVerified = identity.email !== null && (claims.email_verified === true || claims.email_verified === "true");
      return { identity, emailVerified, authenticatedAt: typeof signedInAt === "number" && Number.isFinite(signedInAt) ? signedInAt : null };
    },
  };
}
