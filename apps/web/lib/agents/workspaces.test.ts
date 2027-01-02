import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { mockProvider } from "@livepeer/api-client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const jar = vi.hoisted(() => ({ session: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (jar.session ? { value: jar.session } : undefined) }) }));

import { POST as mcp } from "../../app/api/mcp/route";
import { POST as apiPost } from "../../app/api/v1/[...path]/route";
import { POST as approve } from "../../app/api/oauth/approve/route";
import { POST as register } from "../../app/api/oauth/register/route";
import { POST as token } from "../../app/api/oauth/token/route";
import { SESSION_COOKIE, startSession } from "../auth/session";
import { emptyDatabase, useTestDatabase } from "../data/testing";
import { agentConnections } from "./index";
import { readRequest, ticketFor } from "./request";

/** Which workspace an agent and an open page spend from, through the routes themselves. */
const ORIGIN = "http://localhost:3100";
const SECRET = "a-session-secret-for-the-agent-workspace-tests";
const CALLBACK = "http://localhost:4100/callback";
const PRIYA = "usr_demo_priya";
const NORTHLIGHT = "wsp_northlight";
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-agent-workspaces-"));
const config = path.join(dir, "instance.config.json");

useTestDatabase();
beforeAll(() => {
  writeFileSync(config, JSON.stringify({ name: "Test", surfaces: { app: true, console: true, api: true, mcp: true }, auth: { provider: "mock", signUp: "open" }, payments: { provider: "mock", mode: "merchant" } }));
  vi.stubEnv("INSTANCE_CONFIG", config);
  vi.stubEnv("MOCK_ONLY", "1");
  vi.stubEnv("SESSION_SECRET", SECRET);
});
beforeEach(async () => {
  await emptyDatabase();
  jar.session = (await startSession({ userId: PRIYA, name: "Priya Raman", email: "priya@example.test", role: "user" }, { builderKey: null })).token;
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const post = (at: string, body: string, headers: Record<string, string> = {}) => new NextRequest(`${ORIGIN}${at}`, { method: "POST", body, headers: { host: "localhost:3100", ...headers } });
const form = (at: string, fields: Record<string, string>) => post(at, new URLSearchParams(fields).toString(), { "content-type": "application/x-www-form-urlencoded", origin: ORIGIN });

/** Approves an agent with what the page's form sent. */
async function approved(fields: Record<string, string>) {
  const { client_id: clientId } = (await (await register(post("/api/oauth/register", JSON.stringify({ client_name: "Claude Code", redirect_uris: [CALLBACK] })))).json()) as { client_id: string };
  const verifier = "v".repeat(43);
  const params = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: CALLBACK, state: "s1", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", resource: `${ORIGIN}/api/mcp` });
  const read = readRequest(params, ORIGIN, SECRET, { api: true, mcp: true });
  if (!("request" in read)) throw new Error("The request wasn't shown.");
  const response = await approve(form("/api/oauth/approve", { ticket: ticketFor(read.request, PRIYA, SECRET), decision: "approve", limit: "", ...fields }));
  const connect = async () => {
    const code = new URL(response.headers.get("location")!).searchParams.get("code")!;
    const answer = await token(form("/api/oauth/token", { grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: CALLBACK }));
    return ((await answer.json()) as { access_token: string }).access_token;
  };
  return { status: response.status, connect };
}
const tools = (accessToken: string) => mcp(post("/api/mcp", JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }), { authorization: `Bearer ${accessToken}` }));

describe("the workspace an agent is connected in", () => {
  it("is the one chosen, not the one its person happens to be in", async () => {
    const { connect } = await approved({ workspace: NORTHLIGHT });
    expect((await agentConnections().find(await connect()))?.workspaceId).toBe(NORTHLIGHT);
  });

  it("is never one its person doesn't belong to", async () => {
    expect((await approved({ workspace: "wsp_harbour_nobody" })).status).toBe(400);
  });

  it("is where it stops when its person leaves, and it follows them nowhere", async () => {
    const accessToken = await (await approved({ workspace: NORTHLIGHT })).connect();
    expect((await tools(accessToken)).status).toBe(200);
    await mockProvider().workspaces.removeMember(NORTHLIGHT, PRIYA);
    expect((await tools(accessToken)).status).toBe(403);
  });
});

describe("a page left open while its person moved to another workspace", () => {
  const make = (workspace: string | null) =>
    apiPost(post("/api/v1/generations", JSON.stringify({ kind: "image", app: "text-to-image", prompt: "A pier at dawn" }), { cookie: `${SESSION_COOKIE}=${jar.session}`, origin: ORIGIN, ...(workspace ? { "livepeer-workspace": workspace } : {}) }), { params: Promise.resolve({ path: ["generations"] }) });

  it("can't spend from the one they moved to", async () => {
    const refused = await make(NORTHLIGHT);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: "workspace_changed" } });
  });

  it("works while it is still theirs, and for a caller that names none", async () => {
    for (const workspace of [PRIYA, null]) expect((await make(workspace)).status).not.toBe(409);
  });
});
