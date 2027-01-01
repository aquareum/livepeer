import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GET as get, POST as post } from "../../app/api/v1/[...path]/route";
import { apiFor } from "../api";
import { useTestDatabase } from "../data/testing";
import { openAi } from "./openai-route";

/** What whoever made a key sees of its first call, through the API's routes on sample data. */
useTestDatabase();
beforeAll(() => {
  vi.stubEnv("MOCK_ONLY", "1");
  vi.stubEnv("SESSION_SECRET", "a-session-secret-for-the-first-call-tests");
});
afterAll(() => vi.unstubAllEnvs());

const client = () => apiFor({ id: "usr_first_call", name: "Lima" });
const make = async (limits: { limitCredits?: number; models?: string[] } = {}) => (await (await client()).createApiKey("CLI", limits)).data;
const firstCall = async (id: string) => (await (await client()).listApiKeys()).data.find((key) => key.id === id)?.first_call;
async function call(secret: string, method: "GET" | "POST", path: string, body?: object): Promise<Record<string, unknown> & { error?: { message: string } }> {
  const url = new URL(`http://localhost/api/v1/${path}`);
  const request = new NextRequest(url, { method, headers: { authorization: `Bearer ${secret}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return (await (await (method === "GET" ? get : post)(request, { params: Promise.resolve({ path: url.pathname.split("/").slice(3) }) })).json()) as Record<string, unknown>;
}
const send = (secret: string) => openAi(new NextRequest("http://localhost/api/v1/videos", { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: JSON.stringify({ model: "text-to-video", prompt: "A gull over a pier" }) }), ["videos"]);
const PICTURE = { kind: "image", app: "text-to-image", prompt: "A gull over a pier" };

describe("a new key's first call", () => {
  it("is nothing until it is used, then what it ran and what that cost, which stays", async () => {
    const key = await make();
    expect(key.first_call).toBeNull();
    await call(key.secret, "GET", "balance");
    expect(await firstCall(key.id)).toMatchObject({ app: null, credits_charged: null, refused: null });
    const made = await call(key.secret, "POST", "generations", PICTURE);
    const noted = await firstCall(key.id);
    expect(noted).toMatchObject({ app: "text-to-image", credits_charged: made.credits_charged, refused: null });
    expect(JSON.stringify(noted)).not.toContain("gull");
    await call(key.secret, "POST", "generations", { ...PICTURE, app: "nothing-like-it" });
    await call(key.secret, "POST", "generations", PICTURE);
    expect(await firstCall(key.id)).toEqual(noted);
  });

  it("says why it didn't run, in the caller's words, until one does", async () => {
    const key = await make({ limitCredits: 1, models: ["text-to-video"] });
    const refused = await call(key.secret, "POST", "generations", PICTURE);
    expect(await firstCall(key.id)).toMatchObject({ app: "text-to-image", credits_charged: null, refused: refused.error?.message });
    // Reading something doesn't hide it.
    await call(key.secret, "GET", "balance");
    expect((await firstCall(key.id))?.refused).toBe(refused.error?.message);
    await (await client()).changeApiKey(key.id, { limitCredits: null, models: null });
    await call(key.secret, "POST", "generations", PICTURE);
    expect(await firstCall(key.id)).toMatchObject({ refused: null });
  });

  it("is noted in OpenAI's format too", async () => {
    const key = await make({ limitCredits: 1 });
    expect((await send(key.secret)).status).toBe(402);
    expect(await firstCall(key.id)).toMatchObject({ app: "text-to-video", refused: expect.stringContaining("Nothing was started") as string });
  });

  it("isn't noted once the key is a day old", async () => {
    const old = await make();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 25 * 60 * 60 * 1000 });
    try {
      expect((await send(old.secret)).status).toBe(200);
      expect(await firstCall(old.id)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
