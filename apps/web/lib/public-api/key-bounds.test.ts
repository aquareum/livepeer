import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST as fal } from "../../app/api/fal/[...path]/route";
import { POST as mcp } from "../../app/api/mcp/route";
import { GET as get, POST as post } from "../../app/api/v1/[...path]/route";
import { apiFor } from "../api";
import { useTestDatabase } from "../data/testing";
import { openAi } from "./openai-route";

/** A person's API key held to a date and to some models, through every format on sample data. */
useTestDatabase();
beforeAll(() => {
  vi.stubEnv("MOCK_ONLY", "1");
  vi.stubEnv("SESSION_SECRET", "a-session-secret-for-the-key-bound-tests");
});
afterEach(() => void vi.useRealTimers());
afterAll(() => vi.unstubAllEnvs());

const PERSON = { id: "usr_bounds", name: "Lima" };
const make = async (bounds: { expiresAt?: string | null; models?: string[] | null }) => (await (await apiFor(PERSON)).createApiKey("CLI", bounds)).data;
const request = (secret: string, url: string, body?: object, scheme = "Bearer") => new NextRequest(url, { method: body ? "POST" : "GET", headers: { authorization: `${scheme} ${secret}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
async function call(secret: string, path: string, body?: object): Promise<{ status: number; text: string }> {
  const url = new URL(`http://localhost/api/v1/${path}`);
  const answer = await (body ? post : get)(request(secret, url.href, body), { params: Promise.resolve({ path: url.pathname.split("/").slice(3) }) });
  return { status: answer.status, text: await answer.text() };
}
const tool = async (secret: string, name: string, input: object = {}) => (await mcp(request(secret, "http://localhost/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: input } }))).text();
const picture = { kind: "image", app: "text-to-image", prompt: "A gull over a pier" };
const VIDEO = "xai/grok-imagine-video/v1.5/lite/text-to-video";

describe("an API key's end date", () => {
  it("refuses the key once it has passed, and says so", async () => {
    const key = await make({ expiresAt: new Date(Date.now() + 60_000).toISOString() });
    expect((await call(key.secret, "balance")).status).toBe(200);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 120_000 });
    expect(await call(key.secret, "balance")).toMatchObject({ status: 401, text: expect.stringContaining("key_expired") as string });
    expect(await tool(key.secret, "get_balance")).toContain("key_expired");
  });
});

describe("an API key's models", () => {
  it("runs one on its list and refuses any other, by its own code", async () => {
    const key = await make({ models: ["text-to-image"] });
    expect((await call(key.secret, "generations", picture)).text).toMatch(/gen_/);
    for (const [path, body] of [["generations", { ...picture, app: "some-other-model" }], ["run", { app: "some-other-model", request: {} }]] as const) {
      expect(await call(key.secret, path, body)).toMatchObject({ status: 403, text: expect.stringContaining("key_model_refused") as string });
    }
    expect(await tool(key.secret, "create_generation", { ...picture, app: "some-other-model" })).toContain("key_model_refused");
  });

  it("lists only what the key may run", async () => {
    const [all, some] = await Promise.all([make({}), make({ models: ["text-to-image"] })]);
    const apps = async (secret: string) => [...(await call(secret, "offerings")).text.matchAll(/"app":"([^"]+)"/g)].map(([, id]) => id);
    expect((await apps(all.secret)).length).toBeGreaterThan(1);
    expect(new Set(await apps(some.secret))).toEqual(new Set(["text-to-image"]));
  });

  it("holds in OpenAI's and fal's formats", async () => {
    const key = await make({ models: ["text-to-image"] });
    const answers = [
      await openAi(request(key.secret, "http://localhost/api/v1/videos", { model: "storyboard/fal-grok-imagine-lite-t2v", prompt: "A gull" }), ["videos"]),
      await fal(request(key.secret, `http://localhost/api/fal/${VIDEO}`, { prompt: "A gull" }, "Key"), { params: Promise.resolve({ path: VIDEO.split("/") }) }),
    ];
    // As theirs do for a model a key has no access to.
    for (const answer of answers) expect([answer.status, await answer.text()]).toEqual([404, expect.stringContaining("this key may not use it")]);
  });

  it("is changed by its own person only", async () => {
    const key = await make({ models: ["text-to-image"] });
    const other = await apiFor({ id: "usr_other", name: "Oona" });
    expect((await other.changeApiKey(key.id, { models: null })).data).toBeNull();
    expect((await other.replaceApiKey(key.id, false)).data).toBeNull();
  });
});
