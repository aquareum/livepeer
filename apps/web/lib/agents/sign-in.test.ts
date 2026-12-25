import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const jar = vi.hoisted(() => ({ session: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (jar.session ? { value: jar.session } : undefined) }) }));

import { POST as mcp } from "../../app/api/mcp/route";
import { GET as apiGet, POST as apiPost } from "../../app/api/v1/[...path]/route";
import { POST as approve } from "../../app/api/oauth/approve/route";
import { POST as register } from "../../app/api/oauth/register/route";
import { POST as revoke } from "../../app/api/oauth/revoke/route";
import { POST as token } from "../../app/api/oauth/token/route";
import { GET as serverMetadata } from "../../app/.well-known/oauth-authorization-server/[[...path]]/route";
import { GET as resourceMetadata } from "../../app/.well-known/oauth-protected-resource/[[...path]]/route";
import { startSession } from "../auth/session";
import { emptyDatabase, everythingKept, useTestDatabase } from "../data/testing";
import { authenticate } from "../public-api/auth";
import { agentConnections } from "./index";
import { readRequest, requestIn, ticketFor } from "./request";
import { TrustedAppRefused, trustedApps } from "./trusted";

/** An agent connecting by having its person sign in, through the routes themselves. */
const ORIGIN = "http://localhost:3100";
const SECRET = "a-session-secret-for-the-agent-sign-in-tests";
const CALLBACK = "http://localhost:4100/callback";
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-agents-"));
const config = path.join(dir, "instance.config.json");

useTestDatabase();
beforeAll(() => {
  writeFileSync(config, JSON.stringify({ name: "Test", surfaces: { app: true, console: true, api: true, mcp: true }, auth: { provider: "mock", signUp: "open" } }));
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
async function answered(params: URLSearchParams, decision: "approve" | "deny" = "approve", from = ORIGIN, limit = "", person = "usr_ines") {
  const read = readRequest(params, ORIGIN, SECRET, { api: true });
  if (!("request" in read)) throw new Error("The request wasn't shown.");
  return approve(form("/api/oauth/approve", { ticket: ticketFor(read.request, person, SECRET), decision, limit }, { origin: from }));
}

async function connected(limit = "", more: Record<string, string> = {}, person = "usr_ines") {
  const { body } = await registered();
  const { verifier, challenge } = pkce();
  const location = new URL((await answered(asking(body.client_id, challenge, more), "approve", ORIGIN, limit, person)).headers.get("location")!);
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
      expect(await agentConnections().setLimit("usr_sam", agent!.id, null)).toBeNull();
      expect(await agentConnections().setLimit("usr_ines", agent!.id, null)).toMatchObject({ limit_credits: null });
      expect((await tool(tokens.access_token, "create_generation", clip("one"))).isError).toBeUndefined();
      expect(await spent()).toBeGreaterThan(0);
    });

    it("isn't taken as no limit when the form's answer has none, or isn't an amount", async () => {
      const { body } = await registered();
      const params = asking(body.client_id, pkce().challenge);
      for (const limit of ["0", "-5", "ten", "1e9", "99999999999"]) expect((await answered(params, "approve", ORIGIN, limit)).status, limit).toBe(400);
      const read = readRequest(params, ORIGIN, SECRET, { api: true });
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

  describe("an app of someone else's, signing a person in to the API", () => {
    const API = `${ORIGIN}/api/v1`;
    const headers = (accessToken: string) => ({ host: "localhost:3100", authorization: `Bearer ${accessToken}` });
    const read = (at: string, accessToken: string) => apiGet(new NextRequest(`${API}/${at}`, { headers: headers(accessToken) }), { params: Promise.resolve({ path: at.split("/") }) });
    const make = (accessToken: string, ref: string) => apiPost(new NextRequest(`${API}/generations`, { method: "POST", headers: headers(accessToken), body: JSON.stringify({ kind: "image", app: "text-to-image", prompt: "A pier", operation_ref: ref }) }), { params: Promise.resolve({ path: ["generations"] }) });

    it("is told by a refusal where to start", async () => {
      const refused = await read("balance", "aqg_nothing");
      expect(refused.status).toBe(401);
      const at = /resource_metadata="([^"]+)"/.exec(refused.headers.get("www-authenticate")!)![1]!;
      const answer = await resourceMetadata(new NextRequest(at, { headers: { host: "localhost:3100" } }), { params: Promise.resolve({ path: ["api", "v1"] }) });
      expect(await answer.json()).toMatchObject({ resource: API, authorization_servers: [ORIGIN] });
    });

    it("makes things as that person, and can touch neither the account nor the console", async () => {
      // Someone with nothing being made, since the sample engine keeps what the tests above started.
      jar.session = (await startSession({ userId: "usr_noor", name: "Noor", email: "noor@example.test", role: "user" }, { builderKey: null })).token;
      const { tokens } = await connected("", { resource: API }, "usr_noor");
      expect((await make(tokens.access_token, "app-1")).status).toBe(200);
      expect(((await (await read("generations", tokens.access_token)).json()) as unknown[]).length).toBe(1);
      for (const at of ["me", "accounts", "agents", "devices", "operator/users"]) expect((await read(at, tokens.access_token)).status, at).toBe(403);
    });

    it("is held to the limit its person set", async () => {
      const { tokens } = await connected("1", { resource: API });
      const refused = await make(tokens.access_token, "app-2");
      expect([refused.status, ((await refused.json()) as { error: { code: string } }).error.code]).toEqual([402, "agent_limit_reached"]);
    });

    it("opens the API and not the MCP server, and an agent's token the other way round", async () => {
      const app = await connected("", { resource: API });
      expect((await call(app.tokens.access_token)).status).toBe(401);
      const agent = await connected();
      expect((await read("balance", agent.tokens.access_token)).status).toBe(401);
      expect((await call(agent.tokens.access_token)).status).toBe(200);
    });

    it("can't turn one approval into the other when it renews, and keeps the one it has", async () => {
      const { tokens, clientId } = await connected();
      const renew = (resource: string) => token(form("/api/oauth/token", { grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: clientId, resource }));
      const refused = await renew(API);
      expect([refused.status, ((await refused.json()) as { error: string }).error]).toEqual([400, "invalid_target"]);
      expect((await renew(`${ORIGIN}/api/mcp`)).status).toBe(200);
    });

    it("has nothing to ask for where the API is off", async () => {
      const { body } = await registered();
      const params = asking(body.client_id, pkce().challenge, { resource: API });
      const off = readRequest(params, ORIGIN, SECRET, { api: false });
      expect("answer" in off && new URL(off.answer).searchParams.get("error")).toBe("invalid_target");
    });

    it("stops when its person disconnects it", async () => {
      const { tokens } = await connected("", { resource: API });
      const [app] = await agentConnections().list("usr_ines");
      await agentConnections().revoke("usr_ines", app!.id);
      expect((await read("balance", tokens.access_token)).status).toBe(401);
    });
  });

  describe("an app an owner trusts", () => {
    const API = `${ORIGIN}/api/v1`;
    const owner = { userId: "usr_owner", name: "Olu" };
    const trust = () => trustedApps().add(owner, { name: "Studio", redirectUri: CALLBACK }, ORIGIN);
    const read = async (at: string, accessToken: string) => {
      const response = await apiGet(new NextRequest(`${API}/${at}`, { headers: { host: "localhost:3100", authorization: `Bearer ${accessToken}` } }), { params: Promise.resolve({ path: at.split("/") }) });
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    };
    /** Signs in as the page does, which looks up whether the app is trusted before it is shown. */
    async function signedIn({ resource = API, shownAs, fields = {} }: { resource?: string; shownAs?: string | null; fields?: Record<string, string> } = {}) {
      const { body } = await registered([CALLBACK], "Anything it likes");
      const { verifier, challenge } = pkce();
      const params = readRequest(asking(body.client_id, challenge, { resource }), ORIGIN, SECRET, { api: true });
      if (!("request" in params)) throw new Error("The request wasn't shown.");
      const app = shownAs === undefined ? ((await trustedApps().at(CALLBACK))?.id ?? null) : shownAs;
      const response = await approve(form("/api/oauth/approve", { ticket: ticketFor(params.request, "usr_ines", SECRET, app), decision: "approve", ...fields }, { origin: ORIGIN }));
      const code = new URL(response.headers.get("location") ?? ORIGIN).searchParams.get("code");
      if (!code) return { response, access: "", refresh: "", clientId: body.client_id };
      const given = (await (await token(form("/api/oauth/token", { grant_type: "authorization_code", code, code_verifier: verifier, client_id: body.client_id, redirect_uri: CALLBACK }))).json()) as { access_token: string; refresh_token: string };
      return { response, access: given.access_token, refresh: given.refresh_token, clientId: body.client_id };
    }

    it("has no limit and is told who signed in, under the owner's name for it, and nothing more", async () => {
      await trust();
      const { access } = await signedIn();
      expect(await read("me", access)).toMatchObject({ status: 200, body: { id: "usr_ines", name: "Inés", email: "ines@example.test", role: "user" } });
      expect(await agentConnections().list("usr_ines")).toMatchObject([{ name: "Studio", limit_credits: null }]);
      // Kept for the app to read, and not for someone with a copy of the database.
      expect(await everythingKept()).not.toContain("ines@example.test");
      for (const at of ["accounts", "agents", "devices", "operator/users", "operator/trusted-apps"]) expect((await read(at, access)).status, at).toBe(403);
    });

    it("can use chat, which an app with a limit can't", async () => {
      const chat = (accessToken: string) => apiPost(new NextRequest(`${API}/conversations`, { method: "POST", headers: { host: "localhost:3100", authorization: `Bearer ${accessToken}` }, body: JSON.stringify({ text: "Hello" }) }), { params: Promise.resolve({ path: ["conversations"] }) });
      const stranger = await signedIn({ fields: { limit: "500" } });
      expect(((await (await chat(stranger.access)).json()) as { error: { code: string } }).error.code).toBe("agent_limit_unpriced");
      await trust();
      expect((await chat((await signedIn()).access)).status).toBe(200);
    });

    it("is signed out everywhere when it is no longer trusted, and is a stranger after", async () => {
      const app = await trust();
      const { access, refresh, clientId } = await signedIn();
      expect(await trustedApps().remove(owner, app.id)).toBe(true);
      expect((await read("me", access)).status).toBe(401);
      expect((await refreshed(refresh, clientId)).status).toBe(400);
      // Shown as trusted, and answered after that ended.
      expect((await signedIn({ shownAs: app.id })).response.headers.get("location")).toBe(`${ORIGIN}/connect/approve?expired=1`);
      vi.spyOn(trustedApps(), "at").mockResolvedValueOnce(app);
      expect((await signedIn({ shownAs: app.id })).response.headers.get("location")).toBe(`${ORIGIN}/connect/approve?expired=1`);
      expect((await signedIn()).response.status).toBe(400);
      const stranger = await signedIn({ fields: { limit: "500" } });
      expect((await read("me", stranger.access)).status).toBe(403);
      expect(await trustedApps().remove(owner, app.id)).toBe(false);
    });

    it("is trusted only for the API, and only at the exact address", async () => {
      await trust();
      expect(await trustedApps().at(`${CALLBACK}/`)).toBeNull();
      expect(await trustedApps().at("http://localhost:4101/callback")).toBeNull();
      const { access } = await signedIn({ resource: `${ORIGIN}/api/mcp`, shownAs: null, fields: { limit: "500" } });
      expect((await call(access)).status).toBe(200);
      expect(await agentConnections().list("usr_ines")).toMatchObject([{ name: "Anything it likes", limit_credits: 500 }]);
    });

    it("is taken with a name and an https address, and on this computer only by an instance that is", async () => {
      const add = (redirectUri: string, origin = "https://video.example.com", name = "Studio") => trustedApps().add(owner, { name, redirectUri }, origin);
      for (const uri of ["", "studio.example.com", "http://studio.example.com/callback", "cursor://x/y", "https://a@studio.example.com/", "https://studio.example.com/#x", CALLBACK, "https://localhost/callback"]) await expect(add(uri), uri).rejects.toBeInstanceOf(TrustedAppRefused);
      await expect(add("https://studio.example.com/callback", undefined, " ")).rejects.toBeInstanceOf(TrustedAppRefused);
      await add(" https://studio.example.com/callback ");
      await expect(add("https://studio.example.com/callback")).rejects.toThrow("already trusted");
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
    const read = readRequest(params, ORIGIN, SECRET, { api: true });
    if (!("request" in read)) throw new Error("unreachable");
    expect(requestIn(ticketFor(read.request, "usr_sam", SECRET), "usr_ines", SECRET)).toBeNull();
    expect(requestIn(ticketFor(read.request, "usr_ines", SECRET, null, Date.now() - 11 * 60_000), "usr_ines", SECRET)).toBeNull();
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
    const read = (more: Record<string, string>) => readRequest(asking(body.client_id, pkce().challenge, more), ORIGIN, SECRET, { api: true });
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
