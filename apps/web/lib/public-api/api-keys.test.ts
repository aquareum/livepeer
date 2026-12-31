import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { schema } from "@livepeer/db";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// The real `apiFor`, watched: what a key's client is built with is the thing under test.
vi.mock("../api", async (original) => {
  const actual = await original<typeof import("../api")>();
  return { ...actual, apiFor: vi.fn(actual.apiFor) };
});

import { POST as mcp } from "../../app/api/mcp/route";
import { GET as route } from "../../app/api/v1/[...path]/route";
import { apiFor } from "../api";
import { API_KEY_REQUESTS_PER_MINUTE, allowApiKey, apiKeys, forgetApiKeys, holdApiKeys } from "../api-keys";
import { postgresBuilderKeyStore } from "../builder-keys/postgres";
import { testDatabase, useTestDatabase } from "../data/testing";

/**
 * A person's API key, through the API route and the MCP route themselves: the real `authenticate()` and
 * the real store, on an instance that is not mock-only and has no engine to call (`docs/api-keys.md`).
 */
const SECRET = "a-session-secret-for-the-api-key-tests";
const ADAM = "usr_kc_adam";
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-api-keys-"));
const configFile = path.join(dir, "instance.config.json");

useTestDatabase();

beforeAll(() => {
  writeFileSync(configFile, JSON.stringify({ name: "Test", surfaces: { app: true, console: true, api: true, mcp: true } }));
  vi.stubEnv("INSTANCE_CONFIG", configFile);
  vi.stubEnv("MOCK_ONLY", "");
  vi.stubEnv("ENGINE_URL", "");
  vi.stubEnv("BUILDER_API_KEY", "");
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("OPERATOR_API_TOKEN", "");
});
beforeEach(async () => {
  await testDatabase().delete(schema.apiKeys);
  await testDatabase().delete(schema.builderKeys);
  vi.mocked(apiFor).mockClear();
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const get = async (pathname: string, token: string) => {
  const segments = pathname.split("/").filter(Boolean);
  const response = await route(new NextRequest(`http://localhost/api/v1/${pathname}`, { headers: { authorization: `Bearer ${token}` } }), { params: Promise.resolve({ path: segments }) });
  const body = (await response.json()) as { error?: { code?: string } };
  return { status: response.status, code: body.error?.code, body };
};

const rpc = (token: string, method: string, params: Record<string, unknown> = {}) =>
  mcp(new NextRequest("http://localhost/api/mcp", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }));

const make = async (userId = ADAM) => (await apiKeys()!.create({ userId, label: "CLI" }));

describe("a person's API key", () => {
  it("acts as the person who made it, with the engine key kept for them and never its own", async () => {
    await postgresBuilderKeyStore(testDatabase(), SECRET).put(ADAM, { keyId: "key_engine_1", token: "lpk_kept_for_adam" });
    const key = await make();

    expect((await get("generations", key.secret)).status).toBe(200);
    // The client is the person's: their id, their own account, their kept engine key, and which key called.
    expect(vi.mocked(apiFor).mock.calls.at(-1)).toEqual([{ id: ADAM, name: "" }, "offered", null, false, "lpk_kept_for_adam", key.id, null, null]);
    // The key itself is given to nothing that could send it on.
    expect(JSON.stringify(vi.mocked(apiFor).mock.calls.at(-1))).not.toContain(key.secret);
  });

  it("works without an engine key, as a signed-in person with none does", async () => {
    const key = await make();
    expect((await get("generations", key.secret)).status).toBe(200);
    expect(vi.mocked(apiFor).mock.calls.at(-1)?.[4]).toBeNull();
  });

  it("manages nothing about the account", async () => {
    const key = await make();
    for (const pathname of ["me", "accounts", "devices"]) expect(await get(pathname, key.secret)).toMatchObject({ status: 403, code: "account_required" });
  });

  it("acts as an account of its own when it is shared, whatever becomes of whoever made it", async () => {
    const account = "shared-key-1";
    await postgresBuilderKeyStore(testDatabase(), SECRET).put(account, { keyId: "key_engine_2", token: "lpk_kept_for_the_key" });
    const key = await apiKeys()!.createShared({ accountId: account, label: "Website", madeBy: ADAM });
    await holdApiKeys(ADAM, true);
    await forgetApiKeys(ADAM);
    expect((await get("generations", key.secret)).status).toBe(200);
    expect(vi.mocked(apiFor).mock.calls.at(-1)).toEqual([{ id: account, name: "" }, "offered", null, false, "lpk_kept_for_the_key", key.id, null, null]);
    for (const pathname of ["me", "accounts", "devices"]) expect(await get(pathname, key.secret)).toMatchObject({ status: 403, code: "account_required" });
  });

  it("is refused once revoked, and when it never was a key", async () => {
    const key = await make();
    await apiKeys()!.revoke(ADAM, key.id);
    expect((await get("generations", key.secret)).status).toBe(401);
    expect((await get("generations", `lpi_${"a".repeat(43)}`)).status).toBe(401);
    // A mock-only instance's demo key is no key here.
    expect((await get("generations", "lpk_mock_only_demo_key")).status).toBe(401);
  });

  it("stops while its person is suspended and says why, then works again", async () => {
    const key = await make();
    const other = await make("usr_kc_sam");
    await holdApiKeys(ADAM, true);
    expect(await get("generations", key.secret)).toMatchObject({ status: 403, code: "account_suspended" });
    expect((await get("generations", other.secret)).status).toBe(200);
    const refused = await rpc(key.secret, "tools/list");
    expect(refused.status).toBe(403);
    expect(JSON.stringify(await refused.json())).toContain("suspended");

    await holdApiKeys(ADAM, false);
    expect((await get("generations", key.secret)).status).toBe(200);
  });

  it("is gone with its person's account", async () => {
    const key = await make();
    const other = await make("usr_kc_sam");
    await forgetApiKeys(ADAM);
    expect((await get("generations", key.secret)).status).toBe(401);
    expect((await get("generations", other.secret)).status).toBe(200);
    expect(await testDatabase().select().from(schema.apiKeys)).toHaveLength(1);
  });

  it("connects an agent over MCP, with the tools a person has and none of an operator's", async () => {
    const key = await make();
    expect((await rpc(key.secret, "initialize")).status).toBe(200);
    const listed = (await (await rpc(key.secret, "tools/list")).json()) as { result: { tools: Array<{ name: string }> } };
    const names = listed.result.tools.map((tool) => tool.name);
    expect(names).toContain("create_generation");
    expect(names.some((name) => name.startsWith("operator_"))).toBe(false);

    const called = (await (await rpc(key.secret, "tools/call", { name: "list_generations", arguments: {} })).json()) as { result: { isError?: boolean } };
    expect(called.result.isError).toBeUndefined();
    expect((await rpc("lpi_not_a_key", "tools/list")).status).toBe(401);
  });

  it("is slowed past its limit for the minute, on its own and nobody else's", async () => {
    const key = await make();
    const other = await make("usr_kc_sam");
    vi.useFakeTimers({ now: Date.parse("2026-12-04T09:00:10Z"), toFake: ["Date"] });
    try {
      expect((await get("generations", key.secret)).status).toBe(200);
      // The rest of the minute's allowance, counted without making each request.
      for (let index = 1; index < API_KEY_REQUESTS_PER_MINUTE; index += 1) expect(allowApiKey(key.id)).toBe(true);
      expect(await get("generations", key.secret)).toMatchObject({ status: 429, code: "rate_limited" });
      expect((await get("generations", other.secret)).status).toBe(200);
      vi.setSystemTime(Date.parse("2026-12-04T09:01:01Z"));
      expect((await get("generations", key.secret)).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it("has a far higher limit when an app shares it among its users, and is told when to come back", async () => {
    const shared = await apiKeys()!.createShared({ accountId: "shared-key-1", label: "Backend", madeBy: ADAM });
    vi.useFakeTimers({ now: Date.parse("2026-12-04T09:00:10Z"), toFake: ["Date"] });
    try {
      for (let index = 0; index < 2999; index += 1) allowApiKey(shared.id, 3000);
      expect((await get("generations", shared.secret)).status).toBe(200);
      const refused = await route(new NextRequest("http://localhost/api/v1/generations", { headers: { authorization: `Bearer ${shared.secret}` } }), { params: Promise.resolve({ path: ["generations"] }) });
      expect([refused.status, refused.headers.get("retry-after")]).toEqual([429, "50"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps nothing that could be used as a key", async () => {
    const key = await make();
    await get("generations", key.secret);
    const kept = JSON.stringify(await testDatabase().select().from(schema.apiKeys));
    expect(kept).not.toContain(key.secret);
    expect(kept).not.toContain(key.secret.slice(8));
  });
});
