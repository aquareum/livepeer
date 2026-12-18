import { mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// The sign-out route asks for the address the request came to, which only a served request has.
vi.mock("./lib/origin", () => ({ origin: async () => "http://localhost" }));

import { GET as callback } from "./app/auth/callback/route";
import { POST as signOut } from "./app/auth/sign-out/route";
import { GET as start } from "./app/auth/start/route";
import { browserSessions } from "./lib/browser-sessions";
import { IDLE_DAYS } from "./lib/browser-sessions/sessions";
import { pausedChanges } from "./lib/operator/paused-changes";
import { emptyDatabase, rowsOf, useTestDatabase } from "./lib/data/testing";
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

  it("sends a guest to sign in, at the front door and at every page", async () => {
    expect(await open("/")).toBe("/sign-in");
    expect(await open("/console")).toBe("/sign-in?next=%2Fconsole");
    expect(await open("/console/models")).toBe("/sign-in?next=%2Fconsole%2Fmodels");
    for (const old of ["/settings/plan", "/studio/settings/plan"]) expect(await open(old)).toBe("/console/account/plan");
    expect(await open("/console/account/plan")).toBe("/sign-in?next=%2Fconsole%2Faccount%2Fplan");
    expect(await open("/sign-in")).toBe("ok");
    expect(await open("/studio/create")).toBe("404");
  });

  it("lands whoever runs it on the admin, and opens the API view there from its old address", async () => {
    const sam = await signIn(OPERATOR);
    expect(await open("/", sam)).toBe("/console");
    expect(await open("/console", sam)).toBe("ok");
    expect(await open("/console/funding", sam)).toBe("ok");
    expect(await open("/developers", sam)).toBe("/console/api");
    expect(await open("/developers/models/livepeer/text-to-video?tab=api", sam)).toBe("/console/models/livepeer/text-to-video?tab=api");
    expect(await open("/operator/grants", sam)).toBe("/console/funding");
    expect(await open("/admin/funding?x=1", sam)).toBe("/console/funding?x=1");
    for (const page of ["/console/account", "/console/account/plan"]) expect(await open(page, sam)).toBe("ok");
    // Its owner pays, so nothing about selling is there, even to them.
    for (const page of ["/console/pricing", "/console/billing", "/console/workspaces"]) expect(await open(page, sam)).toBe("404");
    expect(await open("/studio/library", sam)).toBe("404");
  });

  it("gives someone with no role the pages about themselves and no others, and turns a stranger away", async () => {
    const adam = await signIn(ADAM);
    expect(await open("/", adam)).toBe("/console");
    for (const page of ["/console", "/console/account", "/console/account/privacy", "/console/api", "/console/playground", "/console/models", "/console/costs", "/console/jobs"]) expect(await open(page, adam)).toBe("ok");
    for (const page of ["/console/customers", "/console/settings", "/console/team", "/console/funding", "/console/system", "/console/compute", "/console/pricing"]) expect(await open(page, adam)).toBe("404");
    expect(await signIn(OLA)).toBeNull();
  });
});

describe("an instance with no user app, open to anyone", () => {
  beforeEach(() => configure("open"));

  it("lets a guest read the developer pages, and asks for a sign-in at settings", async () => {
    expect(await open("/")).toBe("/developers");
    expect(await open("/developers")).toBe("ok");
    expect(await open("/developers/models/livepeer/text-to-video")).toBe("ok");
    expect(await open("/developers/playground")).toBe("ok");
    for (const old of ["/developers/keys", "/developers/examples"]) expect(await open(old)).toBe("/developers");
    expect(await open("/settings")).toBe("/sign-in?next=%2Fsettings");
  });

  it("gives a new person the developer console and their account's pages, and nothing of the app or the console", async () => {
    const ola = await signIn(OLA);
    expect(ola).not.toBeNull();
    expect(await open("/", ola)).toBe("/developers");
    expect(await open("/developers/playground", ola)).toBe("ok");
    expect(await open("/settings/usage", ola)).toBe("ok");
    expect(await open("/settings/plan", ola)).toBe("ok");
    for (const page of ["/studio/create", "/studio/library", "/studio/characters", "/studio/chat/cnv_1", "/console"]) expect(await open(page, ola)).toBe("404");
  });

  it("serves the developer console with no console to run the instance from, and only what its surfaces cover", async () => {
    configure("open", { console: false, api: false });
    expect(await open("/")).toBe("/developers");
    expect(await open("/developers")).toBe("ok");
    expect(await open("/developers/playground")).toBe("ok");
    expect(await open("/sign-in")).toBe("ok");
    expect(await open("/console")).toBe("404");
  });
});

describe("the same pages on other instances", () => {
  it("has no developer console, and an account only in the console, with no app, no API and no MCP server", async () => {
    configure("closed", { api: false, mcp: false });
    expect(await open("/")).toBe("/console");
    expect(await open("/developers")).toBe("404");
    expect(await open("/settings")).toBe("/console/account");
    const sam = await signIn(OPERATOR);
    expect(await open("/", sam)).toBe("/console");
    expect(await open("/developers", sam)).toBe("404");
  });

  it("answers as it always has with the user app, whatever sign-up says", async () => {
    for (const mode of ["open", "closed"] as const) {
      configure(mode, { app: true });
      expect(await open("/")).toBe("/studio");
      expect(await open("/?with=mira")).toBe("/studio?with=mira");
      for (const page of ["/studio", "/studio/create", "/studio/characters/mira"]) expect(await open(page)).toBe("ok");
      expect(await open("/studio/video?prompt=a%20red%20kite")).toBe("/studio/create/video?prompt=a%20red%20kite");
      expect(await open("/characters/mira")).toBe("/studio/characters/mira");
      expect(await open("/developers")).toBe("ok");
      expect(await open("/developers/playground")).toBe("ok");
      expect(await open("/developers/keys")).toBe("/developers");
      expect(await open("/settings/plan?x=1")).toBe("/studio/settings/plan?x=1");
      expect(await open("/studio/settings")).toBe("/sign-in?next=%2Fstudio%2Fsettings");
    }
    const adam = await signIn(ADAM);
    expect(await open("/", adam)).toBe("/studio");
    for (const page of ["/console", "/console/account"]) expect(await open(page, adam)).toBe("404");
    expect(await open("/studio/settings", adam)).toBe("ok");
    // Whoever runs it has their account in both, and neither sends them to the other.
    const sam = await signIn(OPERATOR);
    for (const page of ["/studio/settings/plan", "/console/account/plan"]) expect(await open(page, sam)).toBe("ok");
  });
});

describe("staying signed in", () => {
  beforeEach(() => configure("open", { app: true }));
  afterAll(() => vi.useRealTimers());

  it("keeps someone who comes back within thirty days, and asks the rest to sign in, saying why", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const adam = await signIn(ADAM);
    // The cookie holds a token and nothing about the person.
    expect(adam).toMatch(/^aq_session=aqb_[\w-]{43}$/);
    for (let visit = 0; visit < 6; visit += 1) {
      vi.setSystemTime(Date.now() + 20 * 86_400_000);
      expect(await open("/studio/settings", adam), `visit ${visit}`).toBe("ok");
    }
    vi.setSystemTime(Date.now() + (IDLE_DAYS + 1) * 86_400_000);
    const response = await proxy(new NextRequest("http://localhost/studio/settings/usage?range=30d", { headers: { cookie: adam! } }));
    expect(new URL(response.headers.get("location")!).search).toBe("?next=%2Fstudio%2Fsettings%2Fusage%3Frange%3D30d&notice=signed_out");
    // The cookie that opens nothing goes, so the next visit is a guest's and isn't told again.
    expect(response.cookies.get("aq_session")?.value).toBe("");
    // A page a guest may look around is simply shown.
    expect(await open("/studio/create", adam)).toBe("ok");
    vi.useRealTimers();
  });

  it("ends the session on the server at sign-out, so a copy of the cookie opens nothing", async () => {
    const adam = await signIn(ADAM);
    expect(await open("/studio/settings", adam)).toBe("ok");
    await signOut(new NextRequest("http://localhost/auth/sign-out", { method: "POST", headers: { cookie: adam! } }));
    expect(await open("/studio/settings", adam)).toBe("/sign-in?next=%2Fstudio%2Fsettings&notice=signed_out");
    expect(await rowsOf("browser_sessions")).toEqual([]);
  });

  it("signs a person out of every browser at once", async () => {
    const [laptop, desktop, sam] = [await signIn(ADAM), await signIn(ADAM), await signIn(OPERATOR)];
    expect(await browserSessions().endAll("usr_demo_adam")).toBe(2);
    expect(await open("/studio/settings", laptop)).toBe("/sign-in?next=%2Fstudio%2Fsettings&notice=signed_out");
    expect(await open("/studio/settings", desktop)).toBe("/sign-in?next=%2Fstudio%2Fsettings&notice=signed_out");
    expect(await open("/console", sam)).toBe("ok");
  });

  it("replaces the browser's session when its person signs in again, and keeps the request to", async () => {
    const before = await signIn(OPERATOR);
    // Signed out, with no method picked yet: the sign-in page is shown still asking for a new sign-in.
    const asked = await start(new NextRequest("http://localhost/auth/start?fresh=1&next=%2Fconsole%2Fcustomers"));
    expect(new URL(asked.headers.get("location")!).search).toBe("?next=%2Fconsole%2Fcustomers&fresh=1");

    const begun = await start(new NextRequest("http://localhost/auth/start?method=operator&fresh=1&next=%2Fconsole%2Fcustomers", { headers: { cookie: before! } }));
    const done = await callback(new NextRequest(begun.headers.get("location")!, { headers: { cookie: `${before}; aq_auth_flow=${begun.cookies.get("aq_auth_flow")!.value}` } }));
    expect(new URL(done.headers.get("location")!).pathname).toBe("/console/customers");
    const after = `aq_session=${done.cookies.get("aq_session")!.value}`;
    expect(after).not.toBe(before);
    expect(await open("/console", after)).toBe("ok");
    expect(await open("/console", before)).toBe("/sign-in?next=%2Fconsole&notice=signed_out");
    expect(await rowsOf("browser_sessions")).toHaveLength(1);
  });

  /** The id of the session a cookie opens. */
  const idOf = async (cookie: string) => (await browserSessions().find(cookie.slice("aq_session=".length)))!.id;
  /** A change the console paused for the session, as `change()` keeps one. */
  const pause = async (cookie: string) => pausedChanges().pause({ sessionId: await idOf(cookie), userId: "usr_demo_sam", name: "topUpUser", args: ["usr_demo_priya", 50, "ref_1"], page: "/console/customers/usr_demo_priya" });
  /** Follows a sign-in begun with a session through to its end. */
  const finish = async (begun: Response & { cookies: { get(name: string): { value: string } | undefined } }, cookie: string, location = begun.headers.get("location")!) =>
    callback(new NextRequest(location, { headers: { cookie: `${cookie}; aq_auth_flow=${begun.cookies.get("aq_auth_flow")!.value}` } }));
  const CONFIRM = "http://localhost/auth/start?fresh=1&next=%2Fconsole%2Fcustomers%2Fusr_demo_priya";

  it("confirms a signed-in operator as themselves with no method to pick, and carries their paused change to the new session", async () => {
    const before = (await signIn(OPERATOR))!;
    await pause(before);
    const begun = await start(new NextRequest(CONFIRM, { headers: { cookie: before } }));
    // The development sign-in has no page: the confirmation comes straight back, and nothing of the change is in any address.
    expect(new URL(begun.headers.get("location")!).pathname).toBe("/auth/callback");
    expect(begun.headers.get("location")).not.toMatch(/priya|topUp|ref_1/);
    const done = await finish(begun, before);
    expect(new URL(done.headers.get("location")!).pathname).toBe("/console/customers/usr_demo_priya");
    const after = `aq_session=${done.cookies.get("aq_session")!.value}`;
    expect(await pausedChanges().peek(await idOf(after))).toMatchObject({ state: "confirmed", name: "topUpUser", args: ["usr_demo_priya", 50, "ref_1"] });
    expect(await rowsOf("paused_changes")).toHaveLength(1);
  });

  it("begins no sign-in for the framework's background fetches of the start address, only for the browser's own", async () => {
    const before = (await signIn(OPERATOR))!;
    for (const headers of [{ rsc: "1" }, { "next-router-prefetch": "1" }]) {
      const asked = await start(new NextRequest(CONFIRM, { headers: { cookie: before, ...headers } }));
      expect(asked.status).toBe(204);
      expect(asked.cookies.get("aq_auth_flow")).toBeUndefined();
    }
    expect((await start(new NextRequest(CONFIRM, { method: "HEAD", headers: { cookie: before } }))).status).toBe(204);
    expect((await start(new NextRequest(CONFIRM, { headers: { cookie: before } }))).cookies.get("aq_auth_flow")).toBeDefined();
  });

  it("forgets the paused change when someone else signs in to confirm it", async () => {
    const before = (await signIn(OPERATOR))!;
    await pause(before);
    const begun = await start(new NextRequest(`${CONFIRM}&method=google`, { headers: { cookie: before } }));
    const done = await finish(begun, before);
    // Adam is no operator: he lands at the front door, and the change is gone.
    expect(new URL(done.headers.get("location")!).pathname).toBe("/");
    expect(await rowsOf("paused_changes")).toEqual([]);
  });

  it("returns an operator who didn't confirm to their page, still signed in, with the change marked as not made", async () => {
    const before = (await signIn(OPERATOR))!;
    await pause(before);
    const begun = await start(new NextRequest(CONFIRM, { headers: { cookie: before } }));
    // The provider answers without a code, as it does when the person backs out.
    const done = await finish(begun, before, "http://localhost/auth/callback?error=access_denied&state=x");
    expect(new URL(done.headers.get("location")!).pathname).toBe("/console/customers/usr_demo_priya");
    expect(done.cookies.get("aq_session")).toBeUndefined();
    expect(await open("/console", before)).toBe("ok");
    expect(await pausedChanges().peek(await idOf(before))).toMatchObject({ state: "cancelled" });
    expect(await pausedChanges().take(await idOf(before), "usr_demo_sam")).toBeNull();
  });

  it("still sends a failed sign-in with no change waiting to the sign-in page", async () => {
    const before = (await signIn(OPERATOR))!;
    const begun = await start(new NextRequest(CONFIRM, { headers: { cookie: before } }));
    const done = await finish(begun, before, "http://localhost/auth/callback?error=access_denied&state=x");
    expect(new URL(done.headers.get("location")!).pathname).toBe("/sign-in");
  });
});
