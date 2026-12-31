import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GET as get, POST as post } from "../../app/api/v1/[...path]/route";
import { apiFor } from "../api";
import { apiKeys } from "../api-keys";
import { postgresKeyRulesStore } from "../api-keys/rules";
import { testDatabase, useTestDatabase } from "../data/testing";
import { buildOperatorClient } from "../operator/client";
import { eq, schema } from "@livepeer/db";

/** What the owners hold everyone's keys to, through the API on sample data, and where an instance keeps it. */
useTestDatabase();
beforeAll(() => {
  vi.stubEnv("MOCK_ONLY", "1");
  vi.stubEnv("SESSION_SECRET", "a-session-secret-for-the-key-rule-tests");
});
afterAll(() => vi.unstubAllEnvs());

const OPEN = { maxDays: null, limitCredits: null, models: null };
async function call(secret: string, path: string, body?: object): Promise<{ status: number; text: string }> {
  const url = new URL(`http://localhost/api/v1/${path}`);
  const request = new NextRequest(url, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const answer = await (body ? post : get)(request, { params: Promise.resolve({ path: url.pathname.split("/").slice(3) }) });
  return { status: answer.status, text: await answer.text() };
}

describe("rules for everyone's keys", () => {
  it("hold a key someone already has, on its next request", async () => {
    const client = await apiFor({ id: "usr_rules", name: "Lima" });
    const { secret } = (await client.createApiKey("CLI")).data;
    const picture = { kind: "image", app: "text-to-image", prompt: "A gull over a pier" };
    expect((await call(secret, "generations", picture)).text).toMatch(/gen_/);

    const operator = await buildOperatorClient();
    await operator.setKeyRules({ ...OPEN, models: ["some-other-model"] });
    expect(await call(secret, "generations", picture)).toMatchObject({ status: 403, text: expect.stringContaining("key_model_refused") as string });
    await operator.setKeyRules({ ...OPEN, limitCredits: 1 });
    expect(await call(secret, "generations", { ...picture, prompt: "Another" })).toMatchObject({ status: 402, text: expect.stringContaining("key_limit_reached") as string });
    expect((await client.getKeyRules()).data).toEqual({ ...OPEN, limitCredits: 1 });
    await operator.setKeyRules(OPEN);
    expect((await call(secret, "generations", { ...picture, prompt: "A third" })).text).toMatch(/gen_/);
  });

  it("are kept in the instance's database, and stop every key when they can't be read", async () => {
    vi.stubEnv("MOCK_ONLY", "");
    const keys = apiKeys()!;
    const { secret } = await keys.create({ userId: "usr_kept", label: "CLI" });
    await keys.setRules({ ...OPEN, limitCredits: 500 });
    expect((await apiKeys()!.verify(secret))?.spending?.limit_credits).toBe(500);
    expect((await postgresKeyRulesStore(testDatabase()).read()).limitCredits).toBe(500);
    await testDatabase().update(schema.instanceSettings).set({ settings: { limitCredits: "lots" } }).where(eq(schema.instanceSettings.id, "key-rules"));
    await expect(apiKeys()!.verify(secret)).rejects.toThrow("can't be read");
    vi.stubEnv("MOCK_ONLY", "1");
  });
});
