import { afterEach, describe, expect, it, vi } from "vitest";

import { DirectoryRefused, keycloakDirectory, keycloakRealm, keycloakSearch } from "./keycloak";

const ISSUER = "https://sign-in.example/identity/realms/livepeer";
const USERS = [
  { id: "u1", username: "ada@example.com", email: "ada@example.com", firstName: "Ada", lastName: "Lovelace", createdTimestamp: Date.UTC(2026, 10, 30) },
  { id: "u2", username: "grace", email: "grace@example.com" },
  { id: "u3", username: "nobody" },
];

/** Keycloak's token and users routes, answering as `status` says. */
function keycloak(status: { token?: number; users?: number; noScope?: boolean } = {}) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const where = new URL(url);
    asked.push(`${init?.method ?? "GET"} ${where.pathname}${where.search}`);
    if (where.pathname.endsWith("/protocol/openid-connect/token")) {
      const form = new URLSearchParams(String(init?.body));
      if (status.token) return new Response("{}", { status: status.token });
      if (status.noScope && form.has("scope")) return Response.json({ error: "invalid_scope" }, { status: 400 });
      expect(Object.fromEntries(form)).toEqual({ grant_type: "client_credentials", client_id: "livepeer", client_secret: "s3cret", ...(status.noScope ? {} : { scope: "kc-admin-api" }) });
      return Response.json({ access_token: "tok", expires_in: 300 });
    }
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer tok");
    if (status.users) return new Response("{}", { status: status.users });
    const one = /\/users\/([^/?]+)$/.exec(where.pathname)?.[1];
    if (one) {
      const user = USERS.find((entry) => entry.id === one);
      return user ? Response.json(user) : new Response("{}", { status: 404 });
    }
    const search = where.searchParams.get("search")?.replace(/\*/g, "");
    return Response.json(USERS.filter((user) => !search || JSON.stringify(user).includes(search)).slice(0, Number(where.searchParams.get("max"))));
  }));
  return asked;
}

const directory = () => keycloakDirectory({ issuer: ISSUER, clientId: "livepeer", clientSecret: "s3cret" });

afterEach(() => vi.unstubAllGlobals());

describe("people from Keycloak", () => {
  it("knows a Keycloak issuer, and no other", () => {
    expect(keycloakRealm(ISSUER)).toEqual({ base: "https://sign-in.example/identity", realm: "livepeer" });
    expect(keycloakRealm(`${ISSUER}/`)).toEqual({ base: "https://sign-in.example/identity", realm: "livepeer" });
    expect(keycloakRealm("https://accounts.google.com")).toBeNull();
    expect(keycloakDirectory({ issuer: "https://accounts.google.com", clientId: "livepeer", clientSecret: "s3cret" })).toBeNull();
    expect(keycloakDirectory({ issuer: ISSUER, clientId: "livepeer", clientSecret: undefined })).toBeNull();
  });

  it("names people by their name, or else their username or email", async () => {
    const asked = keycloak();
    expect(await directory()?.list({ max: 50 })).toEqual([
      { id: "u1", name: "Ada Lovelace", email: "ada@example.com", joined_at: "2026-11-30T00:00:00.000Z" },
      { id: "u2", name: "grace", email: "grace@example.com", joined_at: null },
      { id: "u3", name: "nobody", email: null, joined_at: null },
    ]);
    expect(asked.at(-1)).toBe("GET /identity/admin/realms/livepeer/users?briefRepresentation=true&first=0&max=50");
  });

  it("lets Keycloak do the search, and reads one person by id", async () => {
    const asked = keycloak();
    const people = directory();
    expect((await people?.list({ search: " grace ", max: 50 }))?.map((person) => person.id)).toEqual(["u2"]);
    expect(asked.at(-1)).toContain("&search=*grace*");
    // With no id the address would be the list's.
    expect(await people?.get(" ")).toBeNull();
    expect(await people?.get("u1")).toMatchObject({ name: "Ada Lovelace" });
    expect(await people?.get("missing")).toBeNull();
    // One token served all three.
    expect(asked.filter((entry) => entry.includes("/token"))).toHaveLength(1);
  });

  it("says when it isn't allowed, and when Keycloak doesn't answer", async () => {
    keycloak({ token: 401 });
    await expect(directory()?.list({ max: 5 })).rejects.toMatchObject({ reason: "not_allowed" });
    keycloak({ token: 400 });
    await expect(directory()?.list({ max: 5 })).rejects.toMatchObject({ reason: "not_allowed" });
    keycloak({ users: 403 });
    await expect(directory()?.list({ max: 5 })).rejects.toMatchObject({ reason: "not_allowed" });
    keycloak({ users: 500 });
    await expect(directory()?.list({ max: 5 })).rejects.toMatchObject({ reason: "unavailable" });
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed");
    }));
    await expect(directory()?.list({ max: 5 })).rejects.toBeInstanceOf(DirectoryRefused);
  });

  it("searches for any part of a word, where Keycloak alone matches only its start", () => {
    expect(keycloakSearch(" gmail ")).toBe("*gmail*");
    expect(keycloakSearch("Ada  Lovelace")).toBe("*Ada* *Lovelace*");
    expect(keycloakSearch('*"a*b"* *')).toBe("*ab*");
    expect(keycloakSearch("  ")).toBe("");
  });

  it("asks without the admin scope where Keycloak is from before it had one", async () => {
    const asked = keycloak({ noScope: true });
    expect(await directory()?.list({ max: 5 })).toHaveLength(3);
    expect(asked.filter((entry) => entry.includes("/token"))).toHaveLength(2);
  });
});
