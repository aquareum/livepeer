import { mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GET as callback } from "./app/auth/callback/route";
import { GET as start } from "./app/auth/start/route";
import { emptyDatabase, useTestDatabase } from "./lib/data/testing";
import { proxy } from "./proxy";

/**
 * What a browser is answered, page by page, on an instance with no user app: the main flow of
 * `docs/developer-only-instance.md`, through the proxy and the sign-in routes themselves.
 */
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-proxy-"));
const configFile = path.join(dir, "instance.config.json");
let writes = 0;

type SignUp = "open" | "invite" | "closed";
function configure(signUp: SignUp, surfaces: Partial<Record<"app" | "console" | "api" | "mcp", boolean>> = {}) {
  writeFileSync(configFile, JSON.stringify({ name: "Test", surfaces: { app: false, console: true, api: true, mcp: true, ...surfaces }, auth: { provider: "mock", signUp } }));
  // The config is read again when its file's time moves on.
  const next = new Date(statSync(configFile).mtimeMs + 2000 * (writes += 1));
  utimesSync(configFile, next, next);
}

useTestDatabase();

beforeAll(() => {
  vi.stubEnv("INSTANCE_CONFIG", configFile);
  vi.stubEnv("MOCK_ONLY", "1");
  vi.stubEnv("SESSION_SECRET", "a-session-secret-for-the-proxy-tests-0001");
});
beforeEach(async () => {
  await emptyDatabase();
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

/** Signs in and answers the session cookie, or null when the instance turned the person away. */
async function signIn(query: Record<string, string>): Promise<string | null> {
  const begun = await start(new NextRequest(`http://localhost/auth/start?${new URLSearchParams(query)}`));
  const done = await callback(new NextRequest(begun.headers.get("location")!, { headers: { cookie: `aq_auth_flow=${begun.cookies.get("aq_auth_flow")!.value}` } }));
  const session = done.cookies.get("aq_session")?.value;
  return session ? `aq_session=${session}` : null;
}

/** What the proxy answers for a page: "ok", "404", or where it sends the browser. */
async function open(pathname: string, cookie: string | null = null): Promise<string> {
  const response = await proxy(new NextRequest(`http://localhost${pathname}`, cookie ? { headers: { cookie } } : {}));
  if (response.status === 404) return "404";
  const location = response.headers.get("location");
  if (!location) return "ok";
  const url = new URL(location);
  return `${url.pathname}${url.search}`;
}

const OPERATOR = { method: "operator" };
const ADAM = { method: "google" };
const OLA = { method: "email", email: "ola@new.example.test" };

describe("an instance with no user app, closed to new accounts", () => {
  beforeEach(() => configure("closed"));

  it("sends a guest to sign in, at the front door and at every developer page", async () => {
    expect(await open("/")).toBe("/sign-in");
    expect(await open("/developers")).toBe("/sign-in?next=%2Fdevelopers");
    expect(await open("/developers/models")).toBe("/sign-in?next=%2Fdevelopers%2Fmodels");
    expect(await open("/developers/playground")).toBe("/sign-in?next=%2Fdevelopers%2Fplayground");
    expect(await open("/developers/keys")).toBe("/sign-in?next=%2Fdevelopers%2Fkeys");
    expect(await open("/settings/usage")).toBe("/sign-in?next=%2Fsettings%2Fusage");
    expect(await open("/sign-in")).toBe("ok");
    expect(await open("/studio")).toBe("404");
  });

  it("lands an operator on the console, and lets them into the developer console to make a key", async () => {
    const sam = await signIn(OPERATOR);
    expect(await open("/", sam)).toBe("/operator");
    expect(await open("/operator", sam)).toBe("ok");
    expect(await open("/developers", sam)).toBe("ok");
    expect(await open("/developers/keys", sam)).toBe("ok");
    expect(await open("/settings/plan", sam)).toBe("ok");
    expect(await open("/library", sam)).toBe("404");
  });

  it("lands someone who already has an account on the developer console, and turns a stranger away", async () => {
    const adam = await signIn(ADAM);
    expect(await open("/", adam)).toBe("/developers");
    expect(await open("/developers/keys", adam)).toBe("ok");
    expect(await open("/operator", adam)).toBe("404");
    expect(await signIn(OLA)).toBeNull();
  });
});

describe("an instance with no user app, open to anyone", () => {
  beforeEach(() => configure("open"));

  it("lets a guest read the developer pages, and asks for a sign-in at keys and settings", async () => {
    expect(await open("/")).toBe("/developers");
    expect(await open("/developers")).toBe("ok");
    expect(await open("/developers/models/livepeer/text-to-video")).toBe("ok");
    expect(await open("/developers/playground")).toBe("ok");
    expect(await open("/developers/examples")).toBe("ok");
    expect(await open("/developers/keys")).toBe("/sign-in?next=%2Fdevelopers%2Fkeys");
    expect(await open("/settings")).toBe("/sign-in?next=%2Fsettings");
  });

  it("gives a new person the developer console and their account's pages, and nothing of the app or the console", async () => {
    const ola = await signIn(OLA);
    expect(ola).not.toBeNull();
    expect(await open("/", ola)).toBe("/developers");
    expect(await open("/developers/keys", ola)).toBe("ok");
    expect(await open("/settings/usage", ola)).toBe("ok");
    expect(await open("/settings/plan", ola)).toBe("ok");
    for (const page of ["/studio", "/library", "/characters", "/chat/cnv_1", "/operator"]) expect(await open(page, ola)).toBe("404");
  });

  it("serves the developer console with no console to run the instance from, and only what its surfaces cover", async () => {
    configure("open", { console: false, api: false });
    expect(await open("/")).toBe("/developers");
    expect(await open("/developers")).toBe("ok");
    expect(await open("/developers/playground")).toBe("404");
    expect(await open("/sign-in")).toBe("ok");
    expect(await open("/operator")).toBe("404");
  });
});

describe("the same pages on other instances", () => {
  it("has no developer console and no account pages with no app, no API and no MCP server", async () => {
    configure("closed", { api: false, mcp: false });
    expect(await open("/")).toBe("/operator");
    expect(await open("/developers")).toBe("404");
    expect(await open("/settings")).toBe("404");
    const sam = await signIn(OPERATOR);
    expect(await open("/", sam)).toBe("/operator");
    expect(await open("/developers", sam)).toBe("404");
  });

  it("answers as it always has with the user app, whatever sign-up says", async () => {
    for (const mode of ["open", "closed"] as const) {
      configure(mode, { app: true });
      expect(await open("/")).toBe("ok");
      expect(await open("/studio")).toBe("ok");
      expect(await open("/developers")).toBe("ok");
      expect(await open("/developers/playground")).toBe("ok");
      expect(await open("/developers/keys")).toBe("/sign-in?next=%2Fdevelopers%2Fkeys");
      expect(await open("/settings")).toBe("/sign-in?next=%2Fsettings");
    }
    const adam = await signIn(ADAM);
    expect(await open("/", adam)).toBe("ok");
    expect(await open("/operator", adam)).toBe("404");
  });
});
