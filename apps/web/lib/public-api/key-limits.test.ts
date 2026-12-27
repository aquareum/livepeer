import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST as fal } from "../../app/api/fal/[...path]/route";
import { POST as mcp } from "../../app/api/mcp/route";
import { GET as get, POST as post } from "../../app/api/v1/[...path]/route";
import { apiFor } from "../api";
import { useTestDatabase } from "../data/testing";
import { openAi } from "./openai-route";

/** A person's API key held to what they let it spend, through the API and MCP routes on sample data. */
useTestDatabase();
beforeAll(() => {
  vi.stubEnv("MOCK_ONLY", "1");
  vi.stubEnv("SESSION_SECRET", "a-session-secret-for-the-key-limit-tests");
});
afterAll(() => vi.unstubAllEnvs());

const PERSON = { id: "usr_limits", name: "Lima" };
const make = async (limits: { limitCredits?: number | null; dailyLimitCredits?: number | null } = {}) => (await (await apiFor(PERSON)).createApiKey("CLI", limits)).data;
const change = async (id: string, limits: { limitCredits?: number | null; dailyLimitCredits?: number | null }) => (await (await apiFor(PERSON)).setApiKeyLimit(id, limits)).data;

type Answer = Record<string, unknown> & { error?: { code: string; message: string } };
async function call(secret: string, method: "GET" | "POST", path: string, body?: object): Promise<Answer> {
  const url = new URL(`http://localhost/api/v1/${path}`);
  const request = new NextRequest(url, { method, headers: { authorization: `Bearer ${secret}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return (await (await (method === "GET" ? get : post)(request, { params: Promise.resolve({ path: url.pathname.split("/").slice(3) }) })).json()) as Answer;
}
const clip = (ref: string) => ({ kind: "image", app: "text-to-image", prompt: "A gull over a pier", operation_ref: ref });
const price = async (secret: string) => (await call(secret, "GET", "generations/quote?kind=image&app=text-to-image")).credits as number;

describe("an API key's spending limits", () => {
  it("refuses what would pass the day's or the month's, before it starts, and says what is left", async () => {
    const cost = await price((await make()).secret);
    const key = await make({ limitCredits: cost * 10, dailyLimitCredits: cost });
    const made = await call(key.secret, "POST", "generations", clip("one"));
    expect(made.id).toMatch(/^gen_/);
    expect((await call(key.secret, "POST", "generations", clip("one"))).id).toBe(made.id);
    expect((await call(key.secret, "POST", "generations", clip("two"))).error).toMatchObject({ code: "key_limit_reached", message: expect.stringMatching(/this key has .* today/) as string });
    expect(await call(key.secret, "GET", "balance")).toMatchObject({ key_limit: { left_credits: cost * 9, left_today_credits: 0 } });
    const [listed] = (await (await apiFor(PERSON)).listApiKeys()).data.filter(({ id }) => id === key.id);
    expect(listed?.spending).toMatchObject({ limit_credits: cost * 10, daily_limit_credits: cost, spent_credits: cost, spent_today_credits: cost });
  });

  it("refuses what has no price first, and doesn't offer it over MCP, until the limits are gone", async () => {
    const key = await make({ dailyLimitCredits: 500 });
    const tools = async () => ((await (await mcp(new NextRequest("http://localhost/api/mcp", { method: "POST", headers: { authorization: `Bearer ${key.secret}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }))).json()) as { result: { tools: Array<{ name: string }> } }).result.tools.map(({ name }) => name);
    expect((await call(key.secret, "POST", "run", { app: "text-to-image", request: {} })).error?.code).toBe("key_limit_unpriced");
    expect(await tools()).not.toContain("run_capability");
    expect((await change(key.id, { dailyLimitCredits: null }))?.spending).toMatchObject({ limit_credits: null, daily_limit_credits: null });
    expect((await call(key.secret, "POST", "run", { app: "text-to-image", request: {} })).error).toBeUndefined();
    expect(await tools()).toContain("run_capability");
  });

  it("holds in OpenAI's and fal's formats, with a refusal their libraries don't send again", async () => {
    const key = await make({ limitCredits: 1 });
    const send = (url: string, scheme: string, body: object) => new NextRequest(url, { method: "POST", headers: { authorization: `${scheme} ${key.secret}`, "content-type": "application/json" }, body: JSON.stringify(body) });
    const model = "xai/grok-imagine-video/v1.5/lite/text-to-video";
    const answers = [
      await openAi(send("http://localhost/api/v1/videos", "Bearer", { model: "storyboard/fal-grok-imagine-lite-t2v", prompt: "A gull over a pier" }), ["videos"]),
      await fal(send(`http://localhost/api/fal/${model}`, "Key", { prompt: "A gull over a pier" }), { params: Promise.resolve({ path: model.split("/") }) }),
    ];
    for (const answer of answers) {
      expect(answer.status).toBe(402);
      expect(await answer.text()).toContain("this key has");
    }
    expect((await (await apiFor(PERSON)).listApiKeys()).data.find(({ id }) => id === key.id)?.spending?.spent_credits).toBe(0);
  });

  it("is changed by its own person only", async () => {
    const key = await make({ limitCredits: 5 });
    expect((await (await apiFor({ id: "usr_other", name: "Oona" })).setApiKeyLimit(key.id, { limitCredits: null })).data).toBeNull();
  });
});
