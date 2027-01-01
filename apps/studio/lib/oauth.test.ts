import { createHash } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const INSTANCE = "https://video.example";
const AT = { instance: INSTANCE, app: "https://studio.example", inside: null, chosen: false };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let answers: Record<string, () => Response>;
let sent: Array<{ path: string; body: string }>;

beforeEach(() => {
  vi.resetModules();
  sent = [];
  answers = {
    "/.well-known/oauth-authorization-server": () => json({ issuer: INSTANCE, authorization_endpoint: `${INSTANCE}/connect/approve`, token_endpoint: `${INSTANCE}/api/oauth/token`, registration_endpoint: `${INSTANCE}/api/oauth/register`, revocation_endpoint: `${INSTANCE}/api/oauth/revoke` }),
    "/api/oauth/register": () => json({ client_id: "app-1" }, 201),
    "/api/oauth/token": () => json({ access_token: "a", refresh_token: "r", expires_in: 3600 }),
  };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url);
    sent.push({ path: pathname, body: String(init?.body ?? "") });
    return answers[pathname]!();
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("signing in with an instance", () => {
  it("asks for the instance's API, with a challenge only this app can answer", async () => {
    const { begin } = await import("./oauth");
    const { url, flow } = await begin(AT, "/studio/library");
    const asked = Object.fromEntries(new URL(url).searchParams);
    expect(asked).toMatchObject({ client_id: "app-1", redirect_uri: "https://studio.example/studio/callback", resource: `${INSTANCE}/api/v1`, state: flow.state, code_challenge_method: "S256" });
    expect(asked.code_challenge).toBe(createHash("sha256").update(flow.verifier).digest("base64url"));
  });

  it("asks only for a confirmation when that is all it is after", async () => {
    const { begin } = await import("./oauth");
    expect(new URL((await begin(AT, "/studio")).url).searchParams.has("purpose")).toBe(false);
    const { url, flow } = await begin(AT, "/studio/api?key=new", { confirming: true });
    expect([new URL(url).searchParams.get("purpose"), flow.confirming]).toEqual(["confirm", true]);
  });

  it("is sent back to where the desktop app waits, when that is where it runs", async () => {
    vi.stubEnv("SIGN_IN_RETURN", "http://127.0.0.1:53117/studio/signed-in");
    const { begin, finish } = await import("./oauth");
    const { url, flow } = await begin(AT, "/studio");
    expect(new URL(url).searchParams.get("redirect_uri")).toBe("http://127.0.0.1:53117/studio/signed-in");
    await finish(AT, new URLSearchParams({ state: flow.state, iss: INSTANCE, code: "c" }), flow);
    expect(new URLSearchParams(sent.at(-1)!.body).get("redirect_uri")).toBe("http://127.0.0.1:53117/studio/signed-in");
  });

  it("reaches the instance beside it at an address of its own, and still goes by the one people use", async () => {
    const beside = { ...AT, inside: "http://app:3000" };
    const asked: Array<{ url: string; host: string | null }> = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      asked.push({ url, host: new Headers(init?.headers).get("x-forwarded-host") });
      return answers[new URL(url).pathname]!();
    });
    const { begin, finish } = await import("./oauth");
    const { url, flow } = await begin(beside, "/studio");
    expect(new URL(url).origin).toBe(INSTANCE);
    await finish(beside, new URLSearchParams({ state: flow.state, iss: INSTANCE, code: "c" }), flow);
    expect(asked.map((one) => one.url)).toEqual(expect.arrayContaining(["http://app:3000/.well-known/oauth-authorization-server", "http://app:3000/api/oauth/register", "http://app:3000/api/oauth/token"]));
    expect(new Set(asked.map((one) => one.host))).toEqual(new Set(["video.example"]));
  });

  it("introduces itself once, and again after a failure", async () => {
    const { begin } = await import("./oauth");
    const register = answers["/api/oauth/register"]!;
    answers["/api/oauth/register"] = () => json({}, 503);
    await expect(begin(AT, "/studio/library")).rejects.toThrow("503");
    answers["/api/oauth/register"] = register;
    await begin(AT, "/studio/library");
    await begin(AT, "/studio/library");
    expect(sent.filter(({ path }) => path === "/api/oauth/register")).toHaveLength(2);
  });

  it("trades a code only for the sign-in it began, and only from this instance", async () => {
    const { finish } = await import("./oauth");
    const flow = { state: "s", verifier: "v", clientId: "app-1", next: "/studio", instance: INSTANCE };
    const back = (more: Record<string, string>) => finish(AT, new URLSearchParams({ state: "s", iss: INSTANCE, code: "c", ...more }), flow);
    await expect(back({ state: "other" })).rejects.toMatchObject({ code: "invalid_state" });
    await expect(back({ iss: "https://elsewhere.example" })).rejects.toMatchObject({ code: "invalid_state" });
    expect(sent).toEqual([]);
    expect(await back({})).toMatchObject({ access: "a", refresh: "r", clientId: "app-1" });
    expect(new URLSearchParams(sent.at(-1)!.body).get("code_verifier")).toBe("v");
  });

  it("says when the person declined, and tells a refusal from an instance that is down", async () => {
    const { SignInRefused, finish, renew } = await import("./oauth");
    await expect(finish(AT, new URLSearchParams({ state: "s", iss: INSTANCE, error: "access_denied" }), { state: "s", verifier: "v", clientId: "app-1", next: "/studio", instance: INSTANCE })).rejects.toMatchObject({ code: "access_denied" });
    const tokens = { access: "a", refresh: "r", expiresAt: 0, clientId: "app-1" };
    answers["/api/oauth/token"] = () => json({ error: "invalid_grant" }, 400);
    await expect(renew(AT, tokens)).rejects.toBeInstanceOf(SignInRefused);
    answers["/api/oauth/token"] = () => json({}, 502);
    await expect(renew(AT, tokens)).rejects.not.toBeInstanceOf(SignInRefused);
  });

  it("won't follow something else that answers at the instance's address", async () => {
    const { begin } = await import("./oauth");
    answers["/.well-known/oauth-authorization-server"] = () => json({ issuer: "https://elsewhere.example" });
    await expect(begin(AT, "/studio/library")).rejects.toThrow("elsewhere.example");
  });
});

describe("where Studio and its instance are", () => {
  const from = async (env: Record<string, string>, told?: string) => {
    for (const name of ["LIVEPEER_URL", "APP_URL", "LIVEPEER_INTERNAL_URL"]) vi.stubEnv(name, env[name] ?? "");
    return (await import("./env")).addressesFrom(new Headers(told ? { "x-livepeer-origin": told } : {}));
  };

  it("goes by what it is told when it runs by itself, whatever a request says", async () => {
    expect(await from({ LIVEPEER_URL: "https://video.example/", APP_URL: "https://studio.example" }, "https://elsewhere.example")).toEqual({ instance: "https://video.example", app: "https://studio.example", inside: null, chosen: false });
    expect(await from({}, "https://elsewhere.example")).toEqual({ instance: "http://localhost:3100", app: "http://localhost:3300", inside: null, chosen: false });
  });

  it("is at the instance's address when it runs beside it, and answers nothing that didn't come through it", async () => {
    expect(await from({ LIVEPEER_INTERNAL_URL: "http://127.0.0.1:3000" }, "https://video.example")).toEqual({ instance: "https://video.example", app: "https://video.example", inside: "http://127.0.0.1:3000", chosen: false });
    await expect(from({ LIVEPEER_INTERNAL_URL: "http://127.0.0.1:3000" })).rejects.toThrow("didn't come through it");
  });
});

describe("in the desktop app", () => {
  it("answers its own window alone, and anyone where there is no such window", async () => {
    const { fromOwnWindow } = await import("./env");
    expect(fromOwnWindow(new Headers())).toBe(true);
    vi.stubEnv("DESKTOP_KEY", "k1");
    expect([new Headers(), new Headers({ "x-studio-window": "k2" }), new Headers({ "x-studio-window": "k1" })].map(fromOwnWindow)).toEqual([false, false, true]);
  });
});

describe("what is kept in the browser", () => {
  it("opens only with the secret it was sealed with, and only unchanged", async () => {
    const { seal, unseal } = await import("./seal");
    const value = seal({ access: "a" }, "one");
    expect(unseal(value, "one")).toEqual({ access: "a" });
    expect(unseal(value, "two")).toBeNull();
    // Never the character already there: a fixed ending is sometimes the one the value has.
    expect(unseal(`${value.startsWith("A") ? "B" : "A"}${value.slice(1)}`, "one")).toBeNull();
    expect(unseal("nonsense", "one")).toBeNull();
  });
});
