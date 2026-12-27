import type { HeldSignInMethod } from "../types";

/** Someone who can sign in, as the identity provider knows them. */
export interface Person {
  id: string;
  name: string;
  email: string | null;
  joined_at: string | null;
}

/** Where people's names and emails are read from. The instance keeps no copy of its own. */
export interface PeopleDirectory {
  /** People, a page at a time. `search` is matched by the provider against names, usernames and emails. */
  list(options: { search?: string; max: number }): Promise<Person[]>;
  get(id: string): Promise<Person | null>;
  /** The ways one person can sign in: passkeys first, then accounts elsewhere, then a password. Null for nobody. */
  signInMethods(id: string): Promise<HeldSignInMethod[] | null>;
}

/** Why the directory couldn't be read: not allowed to, or not answering. */
export class DirectoryRefused extends Error {
  readonly reason: "not_allowed" | "unavailable";

  constructor(reason: DirectoryRefused["reason"], message: string) {
    super(message);
    this.name = "DirectoryRefused";
    this.reason = reason;
  }
}

/** The server and realm of a Keycloak issuer (`…/realms/{name}`). Null for any other issuer. */
export function keycloakRealm(issuer: string): { base: string; realm: string } | null {
  const match = /^(https?:\/\/.+?)\/realms\/([^/]+)\/?$/.exec(issuer.trim());
  return match?.[1] && match[2] ? { base: match[1], realm: match[2] } : null;
}

interface KeycloakUser {
  id: string;
  username?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  createdTimestamp?: number;
}

interface KeycloakCredential {
  id: string;
  type: string;
  userLabel?: string;
  createdDate?: number;
}

/** What Keycloak calls a passkey nobody named. It says nothing to its person. */
const UNNAMED = /^WebAuthn Authenticator \(Default Label\)$/;

const methodFrom = ({ id, type, userLabel, createdDate }: KeycloakCredential): HeldSignInMethod | null => {
  // A passkey signs someone in by itself. The other kinds (a code from an app, a key as a second step) don't.
  const kind = type === "webauthn-passwordless" ? "passkey" : type === "password" ? "password" : null;
  if (!kind) return null;
  const name = userLabel?.trim();
  return { kind, id, name: kind === "passkey" && name && !UNNAMED.test(name) ? name : null, provider: null, added_at: createdDate ? new Date(createdDate).toISOString() : null };
};

const person = (user: KeycloakUser): Person => {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return { id: user.id, name: name || user.username || user.email || user.id, email: user.email ?? null, joined_at: user.createdTimestamp ? new Date(user.createdTimestamp).toISOString() : null };
};

/**
 * A search as Keycloak takes one. It matches the start of a name or email unless a word is wrapped in `*`, and
 * every word must match. So each word is wrapped, to find "gmail" in an address, and its own `*` and `"` dropped.
 */
export function keycloakSearch(search: string): string {
  return search.split(/\s+/).map((word) => word.replace(/[*"]/g, "")).filter(Boolean).map((word) => `*${word}*`).join(" ");
}

/** A token is asked for again this long before it runs out. */
const EARLY_MS = 30_000;

/**
 * People read from Keycloak's admin API with the app's own sign-in client, through its service account, which
 * needs the realm-management role `view-users` and the optional client scope `kc-admin-api`, and nothing else. Null when the issuer isn't Keycloak's or there is no
 * client secret.
 */
export function keycloakDirectory(options: { issuer: string; clientId: string; clientSecret: string | undefined; now?: () => number }): PeopleDirectory | null {
  const where = keycloakRealm(options.issuer);
  const { clientSecret } = options;
  if (!where || !clientSecret) return null;
  const now = options.now ?? Date.now;
  const admin = `${where.base}/admin/realms/${encodeURIComponent(where.realm)}`;
  let held: { token: string; until: number } | null = null;

  const refused = (status: number): DirectoryRefused =>
    status === 401 || status === 403
      ? new DirectoryRefused("not_allowed", `Keycloak refused the sign-in client (${status}). Give it a service account with the realm-management role view-users, and the optional client scope kc-admin-api.`)
      : new DirectoryRefused("unavailable", `Keycloak answered ${status}.`);
  const reach = async (url: string, init?: RequestInit): Promise<Response> => {
    try {
      return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(8000) });
    } catch {
      throw new DirectoryRefused("unavailable", "Keycloak didn't answer.");
    }
  };
  const token = async (): Promise<string> => {
    if (held && now() < held.until) return held.token;
    const ask = (scope: string | null): Promise<Response> =>
      reach(`${options.issuer.replace(/\/$/, "")}/protocol/openid-connect/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: options.clientId, client_secret: clientSecret, ...(scope ? { scope } : {}) }) });
    // Since Keycloak 26.8.2 the admin API takes only tokens that asked for its scope, which names it as the audience.
    // A Keycloak from before has no such scope and refuses the request for it (400), so there it is asked without.
    let response = await ask("kc-admin-api");
    if (response.status === 400) response = await ask(null);
    // Keycloak answers 400 or 401 when the client has no service account.
    if (!response.ok) throw refused(response.status === 400 ? 403 : response.status);
    const answer = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!answer.access_token) throw new DirectoryRefused("unavailable", "Keycloak gave no token.");
    held = { token: answer.access_token, until: now() + Math.max(0, (answer.expires_in ?? 60) * 1000 - EARLY_MS) };
    return held.token;
  };
  const read = async <T>(path: string): Promise<T | null> => {
    const response = await reach(`${admin}${path}`, { headers: { authorization: `Bearer ${await token()}` } });
    if (response.status === 404) return null;
    if (!response.ok) {
      if (response.status === 401) held = null;
      throw refused(response.status);
    }
    return (await response.json()) as T;
  };

  return {
    async list({ search, max }) {
      const words = keycloakSearch(search ?? "");
      const query = new URLSearchParams({ briefRepresentation: "true", first: "0", max: String(max), ...(words ? { search: words } : {}) });
      return ((await read<KeycloakUser[]>(`/users?${query}`)) ?? []).map(person);
    },
    async get(id) {
      // With no id the address is the list's.
      if (!id.trim()) return null;
      const user = await read<KeycloakUser>(`/users/${encodeURIComponent(id)}`);
      return user ? person(user) : null;
    },
    async signInMethods(id) {
      if (!id.trim()) return null;
      const user = `/users/${encodeURIComponent(id)}`;
      const [credentials, elsewhere] = await Promise.all([read<KeycloakCredential[]>(`${user}/credentials`), read<Array<{ identityProvider: string; userName?: string }>>(`${user}/federated-identity`)]);
      if (!credentials || !elsewhere) return null;
      const own = credentials.map(methodFrom).filter((entry) => entry !== null);
      return [
        ...own.filter(({ kind }) => kind === "passkey").sort((a, b) => (b.added_at ?? "").localeCompare(a.added_at ?? "")),
        ...elsewhere.map(({ identityProvider, userName }): HeldSignInMethod => ({ kind: "provider", id: null, name: userName ?? null, provider: identityProvider, added_at: null })),
        ...own.filter(({ kind }) => kind === "password"),
      ];
    },
  };
}
