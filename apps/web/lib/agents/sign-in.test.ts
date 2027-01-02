import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { schema } from "@livepeer/db";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const jar = vi.hoisted(() => ({ session: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (jar.session ? { value: jar.session } : undefined) }) }));

import { POST as mcp } from "../../app/api/mcp/route";
import { GET as apiGet, PATCH as apiPatch, POST as apiPost } from "../../app/api/v1/[...path]/route";
import { POST as approve } from "../../app/api/oauth/approve/route";
import { POST as register } from "../../app/api/oauth/register/route";
import { POST as revoke } from "../../app/api/oauth/revoke/route";
import { POST as token } from "../../app/api/oauth/token/route";
import { GET as serverMetadata } from "../../app/.well-known/oauth-authorization-server/[[...path]]/route";
import { GET as resourceMetadata } from "../../app/.well-known/oauth-protected-resource/[[...path]]/route";
import { startSession } from "../auth/session";
import { browserSessions } from "../browser-sessions";
import { forgetInstance } from "../instance";
import { emptyDatabase, everythingKept, testDatabase, useTestDatabase } from "../data/testing";
import { authenticate } from "../public-api/auth";
import { confirmFirst, confirmationCode, confirmationIn, mayConfirmAt } from "./confirmation";
import { agentConnections } from "./index";
import { registerClient } from "./clients";
import { readRequest, requestIn, ticketFor } from "./request";
import { straightIn } from "./straight-in";
import { TrustedAppRefused, appAt, appBeyond, trustedApps } from "./trusted";

/** An agent connecting by having its person sign in, through the routes themselves. */
const ORIGIN = "http://localhost:3100";
const SECRET = "a-session-secret-for-the-agent-sign-in-tests";
const CALLBACK = "http://localhost:4100/callback";
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-agents-"));
const config = path.join(dir, "instance.config.json");

useTestDatabase();
/** This instance shows its customers credits. `more` is what else its config says. */
const writeConfig = (more: object = { pricing: { showCredits: true } }) => writeFileSync(config, JSON.stringify({ name: "Test", surfaces: { app: true, console: true, api: true, mcp: true }, auth: { provider: "mock", signUp: "open" }, ...more }));
beforeAll(() => {
  writeConfig();
  vi.stubEnv("INSTANCE_CONFIG", config);
  vi.stubEnv("MOCK_ONLY", "1");
  vi.stubEnv("SESSION_SECRET", SECRET);
});
beforeEach(async () => {
  await emptyDatabase();
  jar.session = (await startSession({ userId: "usr_ines", name: "Inés", email: "ines@example.test", role: "user" }, { builderKey: null })).token;
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const post = (at: string, body: string, headers: Record<string, string> = {}) => new NextRequest(`${ORIGIN}${at}`, { method: "POST", body, headers: { host: "localhost:3100", ...headers } });
const form = (at: string, fields: Record<string, string>, headers: Record<string, string> = {}) => post(at, new URLSearchParams(fields).toString(), { "content-type": "application/x-www-form-urlencoded", ...headers });
const call = (accessToken: string | null, method = "tools/list", params: object = {}) => mcp(post("/api/mcp", JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), accessToken ? { authorization: `Bearer ${accessToken}` } : {}));

async function registered(uris: unknown = [CALLBACK], name = "Claude Code") {
  const response = await register(post("/api/oauth/register", JSON.stringify({ client_name: name, redirect_uris: uris })));
  return { status: response.status, body: (await response.json()) as { client_id: string; client_name: string; error?: string } };
}

const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

const asking = (clientId: string, challenge: string, more: Record<string, string> = {}) =>
  new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: CALLBACK, state: "s1", code_challenge: challenge, code_challenge_method: "S256", resource: `${ORIGIN}/api/mcp`, ...more });

/** The page reads the request and gives its form a ticket; pressing the button posts it. */
async function answered(params: URLSearchParams, decision: "approve" | "deny" = "approve", from = ORIGIN, limit = "", person = "usr_ines", daily?: string) {
  const read = readRequest(params, ORIGIN, SECRET, { api: true, mcp: true });
  if (!("request" in read)) throw new Error("The request wasn't shown.");
  return approve(form("/api/oauth/approve", { ticket: ticketFor(read.request, person, SECRET), decision, limit, limit_unit: "credits", ...(daily === undefined ? {} : { daily_limit: daily }) }, { origin: from }));
}

async function connected(limit = "", more: Record<string, string> = {}, person = "usr_ines", daily?: string) {
  const { body } = await registered();
  const { verifier, challenge } = pkce();
  const location = new URL((await answered(asking(body.client_id, challenge, more), "approve", ORIGIN, limit, person, daily)).headers.get("location")!);
  const fields = { grant_type: "authorization_code", code: location.searchParams.get("code")!, code_verifier: verifier, client_id: body.client_id, redirect_uri: CALLBACK };
  const response = await token(form("/api/oauth/token", fields));
  return { location, fields, clientId: body.client_id, status: response.status, tokens: (await response.json()) as { access_token: string; refresh_token: string; expires_in: number } };
}
const refreshed = (refreshToken: string, clientId: string) => token(form("/api/oauth/token", { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId }));

describe("connecting an agent by signing in", () => {
  it("tells an agent with no token where to start, and that leads all the way here", async () => {
    const refused = await call(null);
    expect(refused.status).toBe(401);
    const at = /resource_metadata="([^"]+)"/.exec(refused.headers.get("www-authenticate")!)![1]!;
    expect(at).toBe(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`);
    const get = (url: string) => new NextRequest(url, { headers: { host: "localhost:3100" } });
    const resource = await (await resourceMetadata(get(at), { params: Promise.resolve({ path: ["api", "mcp"] }) })).json();
    expect(resource).toMatchObject({ resource: `${ORIGIN}/api/mcp`, authorization_servers: [ORIGIN] });
    expect(await (await serverMetadata(get(`${ORIGIN}/.well-known/oauth-authorization-server`))).json()).toMatchObject({ issuer: ORIGIN, code_challenge_methods_supported: ["S256"], registration_endpoint: `${ORIGIN}/api/oauth/register` });
  });

  it("gives an approved agent the tools, as its person and without the console's", async () => {
    const { location, status, tokens } = await connected();
    expect(`${location.origin}${location.pathname}`).toBe(CALLBACK);
    expect(location.searchParams.get("state")).toBe("s1");
    expect(location.searchParams.get("iss")).toBe(ORIGIN);
    expect(status).toBe(200);
    const tools = ((await (await call(tokens.access_token)).json()) as { result: { tools: Array<{ name: string }> } }).result.tools.map(({ name }) => name);
    expect(tools).toContain("create_generation");
    expect(tools.filter((name) => name.startsWith("operator_") || name === "disconnect_agent")).toEqual([]);
    expect(await agentConnections().list("usr_ines")).toMatchObject([{ name: "Claude Code" }]);
  });

  it("lets an agent that lost an answer ask again without making a second one", async () => {
    const { tokens } = await connected();
    const create = async (prompt: string) => ((await (await call(tokens.access_token, "tools/call", { name: "create_generation", arguments: { kind: "image", app: "text-to-image", prompt, operation_ref: "lost-1" } })).json()) as { result: { isError?: boolean; structuredContent?: { id: string } } }).result;
    const [first, second] = await Promise.all([create("A lighthouse"), create("A lighthouse")]);
    expect(first.structuredContent?.id).toMatch(/^gen_/);
    expect(second.structuredContent?.id).toBe(first.structuredContent?.id);
    expect((await create("A harbour")).isError).toBe(true);
  });

  it("tells an agent why a tool refused, in words and with a code to act on", async () => {
    const { tokens } = await connected();
    const refused = async (args: object) => ((await (await call(tokens.access_token, "tools/call", { name: "create_generation", arguments: args })).json()) as { result: { isError?: boolean; content: Array<{ text: string }>; structuredContent: { error: { code: string; message: string } } } }).result;
    const image = { kind: "image", app: "text-to-image", prompt: "A pier", operation_ref: "code-1" };
    await refused(image);
    for (const [args, code] of [[{ ...image, prompt: "A quay" }, "operation_ref_conflict"], [{ kind: "image", app: "text-to-image" }, "missing_input"]] as const) {
      const { isError, content, structuredContent } = await refused(args);
      expect(isError).toBe(true);
      expect(structuredContent.error.code).toBe(code);
      expect(content[0]!.text).toBe(`${structuredContent.error.message} (code: ${code})`);
    }
  });

  describe("with a spending limit", () => {
    const tool = async (accessToken: string, name: string, args: object = {}) => ((await (await call(accessToken, "tools/call", { name, arguments: args })).json()) as { result: { isError?: boolean; content: Array<{ text: string }>; structuredContent: Record<string, unknown> & { error?: { code: string } } } }).result;
    const clip = (ref: string, prompt = "A gull over a pier") => ({ kind: "video", app: "text-to-video", prompt, duration_seconds: 5, resolution: "720p", operation_ref: ref });
    const price = async (accessToken: string) => (await tool(accessToken, "quote_generation", clip("any"))).structuredContent.credits as number;
    const spent = async () => (await agentConnections().list("usr_ines"))[0]!.spent_credits;

    it("starts what fits, counts it once, and refuses what doesn't", async () => {
      const cost = await price((await connected()).tokens.access_token);
      const { tokens } = await connected(String(cost + 1));
      const made = await tool(tokens.access_token, "create_generation", clip("one"));
      expect(made.structuredContent.id).toMatch(/^gen_/);
      expect((await tool(tokens.access_token, "create_generation", clip("one"))).structuredContent.id).toBe(made.structuredContent.id);
      expect((await tool(tokens.access_token, "quote_generation", clip("two"))).structuredContent).toMatchObject({ affordable: false, agent_limit: { limit_credits: cost + 1, left_credits: 1 } });
      expect((await tool(tokens.access_token, "get_balance")).structuredContent).toMatchObject({ agent_limit: { left_credits: 1 } });
      const refused = await tool(tokens.access_token, "create_generation", clip("two"));
      expect(refused.structuredContent.error?.code).toBe("agent_limit_reached");
      expect(refused.content[0]!.text).toContain("1 credit left");
    });

    it("never lets two at once both take the last of it", async () => {
      const cost = await price((await connected()).tokens.access_token);
      const { tokens } = await connected(String(cost));
      const answers = await Promise.all(["a", "b", "c"].map((ref) => tool(tokens.access_token, "create_generation", clip(ref, `A gull ${ref}`))));
      expect(answers.filter(({ isError }) => !isError)).toHaveLength(1);
    });

    it("doesn't count what never started", async () => {
      const { tokens } = await connected("500");
      expect((await tool(tokens.access_token, "create_generation", { ...clip("bad"), first_frame: "med_nothing" })).isError).toBe(true);
      expect((await tool(tokens.access_token, "create_generation", clip("one"))).isError).toBeUndefined();
      const once = (await tool(tokens.access_token, "get_balance")).structuredContent.agent_limit as { left_credits: number };
      expect((await tool(tokens.access_token, "create_generation", clip("one", "Something else"))).structuredContent.error?.code).toBe("operation_ref_conflict");
      expect((await tool(tokens.access_token, "get_balance")).structuredContent.agent_limit).toEqual(once);
    });

    it("isn't offered, and is refused, what has no price first", async () => {
      const { tokens } = await connected("500");
      const names = async (accessToken: string) => ((await (await call(accessToken)).json()) as { result: { tools: Array<{ name: string }> } }).result.tools.map(({ name }) => name);
      expect(await names(tokens.access_token)).not.toContain("run_capability");
      for (const [name, args] of [["run_capability", { app: "text-to-image" }], ["create_conversation", { text: "Make a clip" }], ["open_session", { app: "live-video-to-video", prompt: "Ink" }]] as const) {
        expect((await tool(tokens.access_token, name, args)).structuredContent.error?.code, name).toBe("agent_limit_unpriced");
      }
      expect(await names((await connected()).tokens.access_token)).toContain("run_capability");
    });

    it("follows its person changing it, and nobody else", async () => {
      const { tokens } = await connected("1");
      expect((await tool(tokens.access_token, "create_generation", clip("one"))).structuredContent.error?.code).toBe("agent_limit_reached");
      const [agent] = await agentConnections().list("usr_ines");
      expect(await agentConnections().setLimit("usr_sam", agent!.id, { limitCredits: null })).toBeNull();
      expect(await agentConnections().setLimit("usr_ines", agent!.id, { limitCredits: null })).toMatchObject({ limit_credits: null });
      expect((await tool(tokens.access_token, "create_generation", clip("one"))).isError).toBeUndefined();
      expect(await spent()).toBeGreaterThan(0);
    });

    it("keeps to a day's limit as well as the month's, says which it would pass, and starts again the next day", async () => {
      // Someone of their own: what others here started is still in progress, and a person can have four at once.
      jar.session = (await startSession({ userId: "usr_teo", name: "Teo", email: "teo@example.test", role: "user" }, { builderKey: null })).token;
      const cost = await price((await connected("", {}, "usr_teo")).tokens.access_token);
      const { tokens } = await connected(String(cost * 10), {}, "usr_teo", String(cost + 1));
      expect((await tool(tokens.access_token, "create_generation", clip("one"))).isError).toBeUndefined();
      expect((await tool(tokens.access_token, "quote_generation", clip("two"))).structuredContent).toMatchObject({ affordable: false, agent_limit: { limit_credits: cost * 10, left_credits: cost * 9, daily_limit_credits: cost + 1, left_today_credits: 1 } });
      const refused = await tool(tokens.access_token, "create_generation", clip("two"));
      expect(refused.structuredContent.error?.code).toBe("agent_limit_reached");
      expect(refused.content[0]!.text).toContain("may spend today");
      const [agent] = await agentConnections().list("usr_teo");
      expect(agent).toMatchObject({ daily_limit_credits: cost + 1, spent_today_credits: cost, spent_credits: cost });
      // Moved to the day before rather than the clock forward, which would end the sign-in too.
      await testDatabase().update(schema.agentSpending).set({ createdAt: new Date(Math.floor(Date.now() / 86_400_000) * 86_400_000 - 1) });
      expect((await agentConnections().list("usr_teo"))[0]!.spent_today_credits).toBe(0);
      expect((await tool(tokens.access_token, "create_generation", clip("two"))).isError).toBeUndefined();
    });

    it("holds an agent with only a daily limit to it, and to what has a price first", async () => {
      const { tokens } = await connected("", {}, "usr_ines", "1");
      const { agent_limit } = (await tool(tokens.access_token, "get_balance")).structuredContent;
      expect(agent_limit).toEqual({ daily_limit_credits: 1, left_today_credits: 1 });
      expect((await tool(tokens.access_token, "create_generation", clip("one"))).structuredContent.error?.code).toBe("agent_limit_reached");
      expect((await tool(tokens.access_token, "run_capability", { app: "text-to-image" })).structuredContent.error?.code).toBe("agent_limit_unpriced");
      const [agent] = await agentConnections().list("usr_ines");
      expect(await agentConnections().setLimit("usr_ines", agent!.id, { limitCredits: 500 })).toMatchObject({ limit_credits: 500, daily_limit_credits: 1 });
      expect(await agentConnections().setLimit("usr_ines", agent!.id, { dailyLimitCredits: null })).toMatchObject({ limit_credits: 500, daily_limit_credits: null });
    });

    it("is told its person's money in dollars unless the owner shows credits", async () => {
      const { tokens } = await connected("500");
      const balance = async () => (await tool(tokens.access_token, "get_balance")).structuredContent;
      expect(await balance()).toMatchObject({ credits: expect.any(Number), agent_limit: { limit_credits: 500 } });
      writeConfig({});
      forgetInstance();
      try {
        expect(await balance()).toMatchObject({ usd: expect.any(String), agent_limit: { limit_usd: "5.00" } });
        expect(await balance()).not.toHaveProperty("credits");
      } finally {
        writeConfig();
        forgetInstance();
      }
    });

    it("isn't taken as no limit when the form's answer has none, or isn't an amount", async () => {
      const { body } = await registered();
      const params = asking(body.client_id, pkce().challenge);
      for (const limit of ["0", "-5", "ten", "1e9", "99999999999"]) expect((await answered(params, "approve", ORIGIN, limit)).status, limit).toBe(400);
      expect((await answered(params, "approve", ORIGIN, "500", "usr_ines", "ten")).status).toBe(400);
      const read = readRequest(params, ORIGIN, SECRET, { api: true, mcp: true });
      if (!("request" in read)) throw new Error("The request wasn't shown.");
      expect((await approve(form("/api/oauth/approve", { ticket: ticketFor(read.request, "usr_ines", SECRET), decision: "approve" }, { origin: ORIGIN }))).status).toBe(400);
    });
  });

  it("tells an agent how to work here as soon as it connects, with nothing else to read", async () => {
    const { tokens } = await connected();
    const { instructions } = ((await (await call(tokens.access_token, "initialize")).json()) as { result: { instructions: string } }).result;
    expect(instructions).toContain(`${ORIGIN}/skill.md`);
    expect(instructions).toContain("quote_generation");
  });

  it("takes a code once, and only from the agent it was made for", async () => {
    const { fields } = await connected();
    expect((await token(form("/api/oauth/token", fields))).status).toBe(400);
    const { body } = await registered();
    const { verifier, challenge } = pkce();
    const code = new URL((await answered(asking(body.client_id, challenge))).headers.get("location")!).searchParams.get("code")!;
    const right = { grant_type: "authorization_code", code, code_verifier: verifier, client_id: body.client_id, redirect_uri: CALLBACK };
    for (const wrong of [{ code_verifier: pkce().verifier }, { client_id: (await registered()).body.client_id }, { redirect_uri: "http://localhost:4101/callback" }, { resource: "https://elsewhere.example/mcp" }]) {
      expect((await token(form("/api/oauth/token", { ...right, ...wrong }))).status).toBe(400);
    }
    expect((await token(form("/api/oauth/token", right))).status).toBe(200);
  });

  it("is a token for the MCP server and opens nothing else", async () => {
    const { tokens } = await connected();
    const request = new NextRequest(`${ORIGIN}/api/v1/me`, { headers: { authorization: `Bearer ${tokens.access_token}` } });
    expect(await authenticate(request)).toBeNull();
    expect(await authenticate(request, { audience: "mcp" })).toMatchObject({ via: "agent", account: null, operator: null });
  });

  describe("an app an owner trusts", () => {
    const API = `${ORIGIN}/api/v1`;
    const owner = { userId: "usr_owner", name: "Olu" };
    const trust = () => trustedApps().add(owner, { name: "Studio", redirectUri: CALLBACK }, ORIGIN);
    const headers = (accessToken: string) => ({ host: "localhost:3100", authorization: `Bearer ${accessToken}` });
    const read = async (at: string, accessToken: string) => {
      const response = await apiGet(new NextRequest(`${API}/${at}`, { headers: headers(accessToken) }), { params: Promise.resolve({ path: at.split("/") }) });
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    };
    const send = async (at: string, accessToken: string, body: object) => {
      const response = await apiPost(new NextRequest(`${API}/${at}`, { method: "POST", headers: headers(accessToken), body: JSON.stringify(body) }), { params: Promise.resolve({ path: [at] }) });
      return { status: response.status, body: (await response.json()) as { error?: { code: string } } };
    };
    const picture = (ref: string) => ({ kind: "image", app: "text-to-image", prompt: "A pier", operation_ref: ref });

    /** Signs in as the page does. Null when the app isn't one the owner trusts, which the page refuses. */
    async function signedIn(person = { userId: "usr_ines", name: "Inés", email: "ines@example.test" }, browser?: { id: string; workspaceId?: string | null }, back = CALLBACK) {
      const { id, workspaceId } = browser ?? (await startSession({ ...person, role: "user" }, { builderKey: null })).session;
      const { body } = await registered([back], "Anything it likes");
      const { verifier, challenge } = pkce();
      const params = readRequest(asking(body.client_id, challenge, { resource: API, redirect_uri: back }), ORIGIN, SECRET, { api: true, mcp: true });
      if (!("request" in params)) throw new Error("The request wasn't read.");
      const code = await straightIn(params.request, { id, workspaceId, ...person }, ORIGIN);
      if (code === null) return null;
      const given = (await (await token(form("/api/oauth/token", { grant_type: "authorization_code", code, code_verifier: verifier, client_id: body.client_id, redirect_uri: back }))).json()) as { access_token: string; refresh_token: string };
      return { access: given.access_token, refresh: given.refresh_token, clientId: body.client_id };
    }

    it("is told by a refusal where to start", async () => {
      const refused = await apiGet(new NextRequest(`${API}/balance`, { headers: headers("aqg_nothing") }), { params: Promise.resolve({ path: ["balance"] }) });
      expect(refused.status).toBe(401);
      const at = /resource_metadata="([^"]+)"/.exec(refused.headers.get("www-authenticate")!)![1]!;
      const answer = await resourceMetadata(new NextRequest(at, { headers: { host: "localhost:3100" } }), { params: Promise.resolve({ path: ["api", "v1"] }) });
      expect(await answer.json()).toMatchObject({ resource: API, authorization_servers: [ORIGIN] });
    });

    it("is the only kind that can sign a person in, and only where the API is on", async () => {
      expect(await signedIn()).toBeNull();
      expect(await agentConnections().list("usr_ines")).toEqual([]);
      const { body } = await registered();
      const off = readRequest(asking(body.client_id, pkce().challenge, { resource: API }), ORIGIN, SECRET, { api: false, mcp: true });
      expect("answer" in off && new URL(off.answer).searchParams.get("error")).toBe("invalid_target");
      const noAgents = readRequest(asking(body.client_id, pkce().challenge), ORIGIN, SECRET, { api: true, mcp: false });
      expect("answer" in noAgents && new URL(noAgents.answer).searchParams.get("error")).toBe("invalid_target");
    });

    it("is what the sign-in page says someone is signing in to", async () => {
      const next = (more: Record<string, string> = {}) => `/connect/approve?${asking("any", "any", { resource: API, ...more })}`;
      expect(await appBeyond(next(), ORIGIN)).toBeNull();
      await trust();
      expect(await appBeyond(next(), ORIGIN)).toMatchObject({ name: "Studio" });
      // An agent that happens to answer at the same address is still an agent.
      for (const other of [next({ resource: `${ORIGIN}/api/mcp` }), next({ redirect_uri: "https://elsewhere.example/callback" }), next({ resource: "https://elsewhere.example/api/v1" }), next({ resource: "nonsense" }), "/studio", "/"]) expect(await appBeyond(other, ORIGIN), other).toBeNull();
    });

    it("can be the instance's own Studio, which no owner has to add and none can remove", async () => {
      const own = `${ORIGIN}/studio/callback`;
      const studio = await appAt(own, ORIGIN);
      expect(studio).toMatchObject({ id: "app_studio", name: "Test" });
      expect(await trustedApps().list()).toEqual([]);
      expect(await trustedApps().remove(owner, "app_studio")).toBe(false);
      for (const other of ["https://elsewhere.example/studio/callback", `${ORIGIN}/studio/callback/more`]) expect(await appAt(other, ORIGIN)).toBeNull();
      // An instance on a home network is at an address no app from outside could register. Its own Studio can.
      const lan = "http://192.168.1.20:3000/studio/callback";
      expect(registerClient({ redirect_uris: [lan] }, SECRET, lan)).toMatchObject({ client: { redirectUris: [lan] } });
      expect(() => registerClient({ redirect_uris: [lan] }, SECRET, null)).toThrow();
    });

    describe("when it is Livepeer Studio on someone's computer", () => {
      const back = "http://127.0.0.1:53117/studio/signed-in";
      const mac = { origin: ORIGIN, "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15" };

      async function shown(redirect = back) {
        const { body } = await registered([redirect], "Safari");
        const { verifier, challenge } = pkce();
        const read = readRequest(asking(body.client_id, challenge, { resource: API, redirect_uri: redirect }), ORIGIN, SECRET, { api: true, mcp: true });
        if (!("request" in read)) throw new Error("The request wasn't read.");
        return { request: read.request, verifier, body: body as typeof body & { trusted: boolean } };
      }
      const press = (request: Parameters<typeof ticketFor>[0], decision = "approve") => approve(form("/api/oauth/approve", { ticket: ticketFor(request, "usr_ines", SECRET), decision }, mac));
      const trade = async (location: string, verifier: string, clientId: string) => (await (await token(form("/api/oauth/token", { grant_type: "authorization_code", code: new URL(location).searchParams.get("code")!, code_verifier: verifier, client_id: clientId, redirect_uri: back }))).json()) as { access_token: string; refresh_token: string };

      it("needs no owner, and is never let straight in", async () => {
        const { request, body } = await shown();
        expect(body.trusted).toBe(true);
        expect(await straightIn(request, { id: "web_any", userId: "usr_ines", name: "Inés", email: null }, ORIGIN)).toBeNull();
        expect(await appBeyond(`/connect/approve?${asking("any", "any", { resource: API, redirect_uri: back })}`, ORIGIN)).toMatchObject({ name: "Livepeer Studio" });
        expect(await trustedApps().list()).toEqual([]);
        expect(await trustedApps().remove(owner, "app_desktop")).toBe(false);
      });

      it("is signed in once its person says so, as an entry of its own that can be signed out alone", async () => {
        const { request, verifier, body } = await shown();
        const { access_token: access, refresh_token: refresh } = await trade((await press(request)).headers.get("location")!, verifier, body.client_id);
        expect((await read("me", access)).body).toMatchObject({ name: "Inés" });
        const browsers = (await read("browsers", access)).body as unknown as Array<{ name: string; current: boolean }>;
        expect(browsers).toHaveLength(2);
        // Named by the instance, not by what the program says of itself.
        expect(browsers.find(({ current }) => current)).toMatchObject({ name: "Livepeer Studio on macOS" });
        await revoke(form("/api/oauth/revoke", { token: refresh }));
        expect((await read("me", access)).status).toBe(401);
        expect(await browserSessions().find(jar.session!)).not.toBeNull();
      });

      it("is given nothing when its person says no", async () => {
        const { request } = await shown();
        const answer = new URL((await press(request, "deny")).headers.get("location")!);
        expect([answer.origin, answer.searchParams.get("error"), answer.searchParams.get("code")]).toEqual(["http://127.0.0.1:53117", "access_denied", null]);
        expect(await browserSessions().list("usr_ines", null)).toHaveLength(1);
      });

      it("is the only program that can be: no other address gets the API by asking", async () => {
        for (const other of [CALLBACK, "http://localhost:53117/studio/signed-in", "http://127.0.0.1:53117/studio/signed-in?to=elsewhere", "http://127.0.0.1:53117/callback"]) {
          const { request, body } = await shown(other);
          expect(body.trusted, other).toBe(false);
          expect((await press(request)).status, other).toBe(403);
        }
      });
    });

    describe("and its person's API keys", () => {
      const STUDIO = `${ORIGIN}/studio/callback`;
      const ines = { userId: "usr_ines", name: "Inés", email: "ines@example.test" };
      const ask = async (method: "POST" | "PATCH", at: string, accessToken: string, body: object) => {
        const response = await (method === "POST" ? apiPost : apiPatch)(new NextRequest(`${API}/${at}`, { method, headers: headers(accessToken), body: JSON.stringify(body) }), { params: Promise.resolve({ path: at.split("/") }) });
        return { status: response.status, body: (await response.json()) as Record<string, unknown> & { error?: { code: string } } };
      };
      const ago = (minutes: number) => Math.floor(Date.now() / 1000) - minutes * 60;
      /** Someone in Studio who signed in some minutes ago. */
      const inStudio = async (minutes: number, back = STUDIO) => {
        const { session } = await startSession({ ...ines, role: "user" }, { builderKey: null, authenticatedAt: ago(minutes) });
        return { session, ...(await signedIn(ines, session, back))! };
      };
      const code = (challenge: string, who: { userId: string; authenticatedAt: number }) => confirmationCode({ codeChallenge: challenge }, { ...who, startedAt: who.authenticatedAt }, SECRET);

      it("are made, changed, replaced and revoked in Studio, by someone who has just signed in", async () => {
        const { access } = await inStudio(1);
        const made = await ask("POST", "keys", access, { label: "Storefront", limit_credits: 500 });
        expect(made).toMatchObject({ status: 200, body: { secret: expect.stringMatching(/^lpi_/) } });
        const listed = (await read("keys", access)).body as unknown as { keys: Array<{ id: string; label: string }>; confirmed_until: string };
        const { id } = listed.keys.find(({ label }) => label === "Storefront")!;
        expect(Date.parse(listed.confirmed_until)).toBeGreaterThan(Date.now());
        expect(JSON.stringify(listed)).not.toContain(made.body.secret as string);
        expect((await ask("PATCH", `keys/${id}`, access, { limit_credits: null })).status).toBe(200);
        const replaced = await ask("POST", `keys/${id}/replace`, access, {});
        expect(replaced.status).toBe(200);
        expect(replaced.body.secret).not.toBe(made.body.secret);
        expect((await ask("POST", `keys/${id}/revoke`, access, {})).status).toBe(200);
        expect((await ask("POST", "keys", access, { label: "x", limit_credits: 1.5 })).body.error?.code).toBe("invalid_input");
      });

      it("need someone who signed in a while ago to confirm it is them, for a new secret and nothing else", async () => {
        const { access, session } = await inStudio(60);
        expect(await read("keys", access)).toMatchObject({ status: 200, body: { confirmed_until: null } });
        expect(await ask("POST", "keys", access, { label: "Storefront" })).toMatchObject({ status: 403, body: { error: { code: "confirm_first" } } });
        expect(await ask("POST", "keys/key_any/replace", access, {})).toMatchObject({ status: 403, body: { error: { code: "confirm_first" } } });
        const { verifier, challenge } = pkce();
        // Kept, since asking the time again at the end can be a second later.
        const signedIn = ago(1);
        const confirmed = code(challenge, { userId: "usr_ines", authenticatedAt: signedIn });
        // Only what asked can use it, and only for the person it is about.
        expect(await ask("POST", "keys/confirm", access, { code: confirmed, verifier: pkce().verifier })).toMatchObject({ status: 400, body: { error: { code: "confirm_first" } } });
        expect(await ask("POST", "keys/confirm", access, { code: code(challenge, { userId: "usr_sam", authenticatedAt: ago(1) }), verifier })).toMatchObject({ status: 403, body: { error: { code: "someone_else" } } });
        expect(await ask("POST", "keys/confirm", access, { code: code(challenge, { userId: "usr_ines", authenticatedAt: ago(11) }), verifier })).toMatchObject({ status: 400, body: { error: { code: "confirm_first" } } });
        expect((await ask("POST", "keys", access, { label: "Storefront" })).status).toBe(403);
        expect((await ask("POST", "keys/confirm", access, { code: confirmed, verifier })).status).toBe(200);
        expect((await ask("POST", "keys", access, { label: "Storefront" })).status).toBe(200);
        // It holds for a quarter of an hour from the sign-in, however often the code is sent.
        vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 15 * 60_000 });
        try {
          expect((await ask("POST", "keys/confirm", access, { code: confirmed, verifier })).status).toBe(400);
          expect((await ask("POST", "keys", access, { label: "Another" })).status).toBe(403);
        } finally {
          vi.useRealTimers();
        }
        expect(await browserSessions().confirmed(session.id)).toBe(signedIn);
      });

      it("are for no other app, even one the owner trusts, and no agent", async () => {
        await trust();
        const { access } = await inStudio(1, CALLBACK);
        for (const answer of [await read("keys", access), await ask("POST", "keys", access, { label: "Storefront" }), await ask("POST", "keys/key_any/revoke", access, {})]) expect(answer).toMatchObject({ status: 403, body: { error: { code: "studio_only" } } });
        const { tokens } = await connected();
        const tools = ((await (await call(tokens.access_token)).json()) as { result: { tools: Array<{ name: string }> } }).result.tools.map(({ name }) => name);
        expect(tools.filter((name) => /api_key|confirm/.test(name))).toEqual([]);
      });

      it("ask for the sign-in once, and say so when it still isn't a recent one", () => {
        const params = new URLSearchParams({ purpose: "confirm", state: "s1" });
        const old = { authenticatedAt: ago(60), startedAt: ago(60) };
        const first = confirmFirst(params, old)!;
        expect(first).toContain("/auth/start");
        const next = new URL(new URL(first, ORIGIN).searchParams.get("next")!, ORIGIN);
        expect([next.pathname, next.searchParams.get("asked")]).toEqual(["/connect/approve", "1"]);
        expect(confirmFirst(next.searchParams, old)).toBe("refused");
        expect(confirmFirst(params, { ...old, authenticatedAt: ago(1) })).toBeNull();
        for (const other of [CALLBACK, "https://elsewhere.example/studio/callback"]) expect(mayConfirmAt(other, ORIGIN), other).toBe(false);
        expect(mayConfirmAt(STUDIO, ORIGIN)).toBe(true);
      });

      it("are confirmed from the app on a computer by pressing Continue, which signs nobody in", async () => {
        const back = "http://127.0.0.1:53117/studio/signed-in";
        const { body } = await registered([back], "Studio");
        const { verifier, challenge } = pkce();
        const shown = readRequest(asking(body.client_id, challenge, { resource: API, redirect_uri: back, purpose: "confirm" }), ORIGIN, SECRET, { api: true, mcp: true });
        if (!("request" in shown)) throw new Error("The request wasn't read.");
        const press = async () => new URL((await approve(form("/api/oauth/approve", { ticket: ticketFor(shown.request, "usr_ines", SECRET), decision: "approve" }, { origin: ORIGIN }))).headers.get("location")!).searchParams;
        const given = (await press()).get("code")!;
        expect(confirmationIn(given, verifier, SECRET)).toMatchObject({ userId: "usr_ines" });
        expect((await token(form("/api/oauth/token", { grant_type: "authorization_code", code: given, code_verifier: verifier, client_id: body.client_id, redirect_uri: back }))).status).toBe(400);
        // A page left open until the sign-in is an old one confirms nothing.
        jar.session = (await startSession({ ...ines, role: "user" }, { builderKey: null, authenticatedAt: ago(6) })).token;
        expect((await press()).get("error")).toBe("login_required");
      });
    });

    it("makes things as its person", async () => {
      await trust();
      // Someone with nothing being made, since the sample engine keeps what the tests above started.
      const { access } = (await signedIn({ userId: "usr_noor", name: "Noor", email: "noor@example.test" }))!;
      expect((await send("generations", access, picture("app-1"))).status).toBe(200);
      expect((await read("generations", access)).body).toHaveLength(1);
    });

    it("opens the API and not the MCP server, and an agent's token the other way round", async () => {
      await trust();
      const { access } = (await signedIn())!;
      expect((await call(access)).status).toBe(401);
      const { tokens, clientId } = await connected();
      expect((await read("balance", tokens.access_token)).status).toBe(401);
      expect((await call(tokens.access_token)).status).toBe(200);
      const renew = (resource: string) => token(form("/api/oauth/token", { grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: clientId, resource }));
      const refused = await renew(API);
      expect([refused.status, ((await refused.json()) as { error: string }).error]).toEqual([400, "invalid_target"]);
      expect((await renew(`${ORIGIN}/api/mcp`)).status).toBe(200);
    });

    describe("and the browser someone signed in to it from", () => {
      const ines = { userId: "usr_ines", name: "Inés", email: "ines@example.test" };
      const browser = () => startSession({ ...ines, role: "user" }, { builderKey: null });

      it("are signed out of together, whichever is asked", async () => {
        await trust();
        const [laptop, phone] = [await browser(), await browser()];
        const [onLaptop, onPhone] = [(await signedIn(ines, laptop.session))!, (await signedIn(ines, phone.session))!];
        await revoke(form("/api/oauth/revoke", { token: onLaptop.refresh }));
        expect(await browserSessions().find(laptop.token)).toBeNull();
        expect((await read("me", onLaptop.access)).status).toBe(401);
        expect((await read("me", onPhone.access)).status).toBe(200);
        await browserSessions().end(phone.token);
        expect((await read("me", onPhone.access)).status).toBe(401);
      });

      it("stay signed in when a new sign-in takes the browser's session over", async () => {
        await trust();
        const [before, after] = [await browser(), await browser()];
        const { access } = (await signedIn(ines, before.session))!;
        await agentConnections().moveBrowser(before.session.id, after.session.id);
        await browserSessions().end(before.token);
        expect((await read("me", access)).status).toBe(200);
      });

      it("are in one account when the app is the instance's own Studio, whichever it was switched in", async () => {
        const adam = { userId: "usr_demo_adam", name: "Jo Rivera", email: "jo@example.test" };
        const { session, token: cookie } = await startSession({ ...adam, role: "user" }, { builderKey: null });
        const { access } = (await signedIn(adam, session, `${ORIGIN}/studio/callback`))!;
        const { accounts, current } = (await read("accounts", access)).body as unknown as { current: string; accounts: Array<{ id: string; kind: string }> };
        const workspace = accounts.find(({ id }) => id !== current)!.id;
        const inStudio = async () => ((await read("me", access)).body as { account: { id: string } }).account.id;
        const here = async () => (await browserSessions().find(cookie))?.workspaceId;
        const switchTo = (id: string) => apiPost(new NextRequest(`${API}/accounts/current`, { method: "POST", headers: headers(access), body: JSON.stringify({ account_id: id }) }), { params: Promise.resolve({ path: ["accounts", "current"] }) });
        await switchTo(workspace);
        expect([await inStudio(), await here()]).toEqual([workspace, workspace]);
        await browserSessions().save({ ...session, workspaceId: null });
        expect([await inStudio(), await here()]).toEqual([current, null]);
        // Signing in to Studio starts in the account the instance is already in.
        const again = (await signedIn(adam, { id: session.id, workspaceId: workspace }, `${ORIGIN}/studio/callback`))!;
        expect(((await read("me", again.access)).body as { account: { id: string } }).account.id).toBe(workspace);
      });

      it("both last while the app is used, though nobody opens the instance", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
          await trust();
          const at = await browser();
          let { refresh, clientId } = (await signedIn(ines, at.session))!;
          for (let week = 0; week < 8; week += 1) {
            vi.advanceTimersByTime(7 * 86_400_000);
            const next = (await (await refreshed(refresh, clientId)).json()) as { access_token: string; refresh_token: string };
            refresh = next.refresh_token;
            expect((await read("me", next.access_token)).status, `week ${week}`).toBe(200);
          }
          expect(await browserSessions().find(at.token)).not.toBeNull();
        } finally {
          vi.useRealTimers();
        }
      });

      it("are the one entry in the person's browsers, and the app is not among their agents", async () => {
        await trust();
        const at = await browser();
        const { access } = (await signedIn(ines, at.session))!;
        expect((await read("browsers", access)).body).toContainEqual(expect.objectContaining({ id: at.session.id, current: true }));
        expect(await agentConnections().list("usr_ines")).toEqual([]);
      });
    });

    it("works in the account its person switches it to", async () => {
      await trust();
      const { access } = (await signedIn({ userId: "usr_demo_adam", name: "Jo Rivera", email: "jo@example.test" }))!;
      const accounts = (await read("accounts", access)).body as unknown as { current: string; accounts: Array<{ id: string; kind: string }> };
      const workspace = accounts.accounts.find(({ id }) => id !== accounts.current)!;
      const switched = await apiPost(new NextRequest(`${API}/accounts/current`, { method: "POST", headers: headers(access), body: JSON.stringify({ account_id: workspace.id }) }), { params: Promise.resolve({ path: ["accounts", "current"] }) });
      expect(switched.status).toBe(200);
      expect(((await read("me", access)).body as { account: { id: string } }).account.id).toBe(workspace.id);
      expect(accounts.current).not.toBe(workspace.id);
    });

    it("is told who signed in and does what they could, and nothing of an operator's", async () => {
      await trust();
      const { access } = (await signedIn())!;
      expect(await read("me", access)).toMatchObject({ status: 200, body: { id: "usr_ines", name: "Inés", email: "ines@example.test", role: "user" } });
      // Kept for the app to read, and not for someone with a copy of the database.
      expect(await everythingKept()).not.toContain("ines@example.test");
      for (const at of ["accounts", "agents", "devices", "browsers"]) expect((await read(at, access)).status, at).toBe(200);
      for (const at of ["operator/users", "operator/trusted-apps"]) expect((await read(at, access)).status, at).toBe(403);
    });

    it("can use chat, whose price is known only afterwards", async () => {
      await trust();
      const { access } = (await signedIn())!;
      expect((await send("conversations", access, { text: "Hello" })).status).toBe(200);
    });

    it("is signed out everywhere when it is no longer trusted, and can't sign anyone in after", async () => {
      const app = await trust();
      const { access, refresh, clientId } = (await signedIn())!;
      expect(await trustedApps().remove(owner, app.id)).toBe(true);
      expect((await read("me", access)).status).toBe(401);
      expect((await refreshed(refresh, clientId)).status).toBe(400);
      // Looked up while it was still in the list, and gone by the time the connection was written.
      vi.spyOn(trustedApps(), "at").mockResolvedValueOnce(app);
      expect(await signedIn()).toBeNull();
      expect(await trustedApps().remove(owner, app.id)).toBe(false);
    });

    it("is trusted only at the exact address", async () => {
      await trust();
      expect(await trustedApps().at(`${CALLBACK}/`)).toBeNull();
      expect(await trustedApps().at("http://localhost:4101/callback")).toBeNull();
    });

    it("is taken with a name and an https address, and on this computer only by an instance that is", async () => {
      const add = (redirectUri: string, origin = "https://video.example.com", name = "Studio") => trustedApps().add(owner, { name, redirectUri }, origin);
      for (const uri of ["", "studio.example.com", "http://studio.example.com/callback", "cursor://x/y", "https://a@studio.example.com/", "https://studio.example.com/#x", CALLBACK, "https://localhost/callback"]) await expect(add(uri), uri).rejects.toBeInstanceOf(TrustedAppRefused);
      await expect(add("https://studio.example.com/callback", undefined, " ")).rejects.toBeInstanceOf(TrustedAppRefused);
      await add(" https://studio.example.com/callback ");
      await expect(add("https://studio.example.com/callback")).rejects.toThrow("already in the list");
      expect(await trustedApps().list()).toMatchObject([{ name: "Studio", redirect_uri: "https://studio.example.com/callback" }]);
    });
  });

  it("stops at once when its person disconnects it, or it signs itself out", async () => {
    const first = await connected();
    const [agent] = await agentConnections().list("usr_ines");
    expect(await agentConnections().revoke("usr_sam", agent!.id)).toBe(false);
    expect(await agentConnections().revoke("usr_ines", agent!.id)).toBe(true);
    expect((await call(first.tokens.access_token)).status).toBe(401);
    expect((await refreshed(first.tokens.refresh_token, first.clientId)).status).toBe(400);
    const second = await connected();
    await revoke(form("/api/oauth/revoke", { token: second.tokens.refresh_token }));
    expect((await call(second.tokens.access_token)).status).toBe(401);
  });

  it("is refused while its person is suspended, and works again after", async () => {
    const { tokens } = await connected();
    await agentConnections().hold("usr_ines", true);
    expect((await call(tokens.access_token)).status).toBe(403);
    await agentConnections().hold("usr_ines", false);
    expect((await call(tokens.access_token)).status).toBe(200);
  });

  it("replaces a refresh token each time, and ends the connection when an old one comes back", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { tokens, clientId } = await connected();
      const next = (await (await refreshed(tokens.refresh_token, clientId)).json()) as { access_token: string; refresh_token: string };
      expect(next.refresh_token).not.toBe(tokens.refresh_token);
      // The answer may have been lost on its way, so the old one still works for a moment.
      const again = (await (await refreshed(tokens.refresh_token, clientId)).json()) as { access_token: string; refresh_token: string };
      expect((await call(again.access_token)).status).toBe(200);
      vi.advanceTimersByTime(2 * 60_000);
      expect((await refreshed(next.refresh_token, clientId)).status).toBe(400);
      expect((await call(again.access_token)).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ends access after an hour, and a connection nobody used for three months", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { tokens, clientId } = await connected();
      vi.advanceTimersByTime(tokens.expires_in * 1000);
      expect((await call(tokens.access_token)).status).toBe(401);
      const next = (await (await refreshed(tokens.refresh_token, clientId)).json()) as { refresh_token: string };
      vi.advanceTimersByTime(90 * 86_400_000);
      expect((await refreshed(next.refresh_token, clientId)).status).toBe(400);
      expect(await agentConnections().list("usr_ines")).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the approval", () => {
  it("is taken only from this instance's page, for the person it was shown to", async () => {
    const { body } = await registered();
    const params = asking(body.client_id, pkce().challenge);
    expect((await answered(params, "approve", "https://elsewhere.example")).status).toBe(403);
    const read = readRequest(params, ORIGIN, SECRET, { api: true, mcp: true });
    if (!("request" in read)) throw new Error("unreachable");
    expect(requestIn(ticketFor(read.request, "usr_sam", SECRET), "usr_ines", SECRET)).toBeNull();
    expect(requestIn(ticketFor(read.request, "usr_ines", SECRET, Date.now() - 11 * 60_000), "usr_ines", SECRET)).toBeNull();
    jar.session = undefined;
    expect((await answered(params)).headers.get("location")).toBe(`${ORIGIN}/connect/approve?expired=1`);
  });

  it("tells the agent when its person says no, and connects nothing", async () => {
    const { body } = await registered();
    const location = new URL((await answered(asking(body.client_id, pkce().challenge), "deny")).headers.get("location")!);
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.has("code")).toBe(false);
    expect(await agentConnections().list("usr_ines")).toEqual([]);
  });

  it("never sends an answer to an address the agent didn't register", async () => {
    const { body } = await registered();
    const read = (more: Record<string, string>) => readRequest(asking(body.client_id, pkce().challenge, more), ORIGIN, SECRET, { api: true, mcp: true });
    expect(read({ redirect_uri: "https://elsewhere.example/callback" })).toEqual({ refused: true });
    expect(read({ redirect_uri: "http://localhost:4100/other" })).toEqual({ refused: true });
    expect(read({ client_id: "aqa_made-up" })).toEqual({ refused: true });
    // A program on the computer takes whichever port is free.
    expect(read({ redirect_uri: "http://localhost:5999/callback" })).toHaveProperty("request");
    expect(read({ code_challenge_method: "plain" })).toHaveProperty("answer");
    expect(read({ resource: "https://elsewhere.example/api/mcp" })).toHaveProperty("answer");
  });
});

describe("registering", () => {
  it("takes addresses on the web, on this computer and an editor's own, and nothing else", async () => {
    for (const uri of ["https://claude.ai/api/mcp/auth_callback", "http://127.0.0.1:33418/", "cursor://anysphere.cursor-mcp/oauth/callback", "https://www.cursor.com/agents/mcp/oauth/callback", "http://localhost:8787/callback"]) expect((await registered([uri])).status).toBe(201);
    for (const uris of [["http://elsewhere.example/cb"], ["javascript:alert(1)"], ["data:text/html,x"], ["https://a@b.example/cb"], ["https://b.example/cb#x"], [], "no", [1]]) expect((await registered(uris)).status).toBe(400);
    expect((await registered([`https://b.example/${"x".repeat(1000)}`])).status).toBe(400);
  });

  it("keeps a name to what can be read", async () => {
    expect((await registered([CALLBACK], "Claude‮ Code\n")).body.client_name).toBe("Claude Code");
    expect((await registered([CALLBACK], "Claude Code (livepeer)")).body.client_name).toBe("Claude Code");
    expect((await registered([CALLBACK], " ")).body.client_name).toBe("An agent");
    expect((await registered([CALLBACK], "x".repeat(200))).body.client_name).toHaveLength(60);
  });
});
