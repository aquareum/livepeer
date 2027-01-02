import { afterEach, describe, expect, it, vi } from "vitest";

import { createApiClient, createMockProvider, NotAvailable } from "./index";
import { readAnswer, readRunCostById, runCapabilityLive } from "./live/run-capability";

const ENGINE = { url: "http://engine.test", token: "lpk_person" };
const PRICING = { creditsPerUsd: 100, default: 1.3 };
const OFFERING = { app: "text-to-image", modes: ["single-shot"], rate_low: null, rate_high: null, rate_status: "ok", stale: false, runner_count: 1, ready_count: 1, observed_at: "2026-12-02T00:00:00Z" };

interface Call {
  url: string;
  method: string;
  body: unknown;
  authorization: string | null;
}

/** An engine that answers the job with `job`, its cost with `cost`, and the catalogue with one offering. */
function engine(job: () => Response, cost: unknown = { status: "observed", fees: { fee_usd: "0.00075" } }, offering: object = OFFERING): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: URL | string, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null, authorization: new Headers(init?.headers).get("authorization") });
      if (url.endsWith("/v1/jobs")) return job();
      if (url.includes("/cost")) return Response.json(cost);
      if (url.includes("/v1/offerings")) return Response.json([offering]);
      return new Response(null, { status: 404 });
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("runCapabilityLive", () => {
  it("sends the body as the job's payload, once, and reads back what it cost", async () => {
    const calls = engine(() => Response.json({ output: { images: [{ url: "https://cdn.test/a.jpg" }] } }, { headers: { "Livepeer-Job-Id": "job_1" } }));
    const run = await runCapabilityLive(ENGINE, OFFERING.app, { prompt: "A lighthouse at dusk" }, PRICING);

    expect(calls[0]).toMatchObject({ url: "http://engine.test/v1/jobs", method: "POST", authorization: "Bearer lpk_person" });
    expect(calls[0]?.body).toMatchObject({ app: OFFERING.app, path: "", payload: { prompt: "A lighthouse at dusk" }, max_attempts: 1 });
    // The engine at the pin refuses return_http_errors on an immediate job with a 400 (only a stream takes it).
    expect(calls[0]?.body).not.toHaveProperty("return_http_errors");
    expect(calls[1]?.url).toBe("http://engine.test/v1/jobs/job_1/cost");
    expect(run).toMatchObject({ status: 200, response: { output: { images: [{ url: "https://cdn.test/a.jpg" }] } }, credits_charged: 1, credits_final: true });
  });

  it("passes a runner's own error on as an answer", async () => {
    engine(() => Response.json({ detail: "prompt is required" }, { status: 422, headers: { "Livepeer-Job-Id": "job_2" } }), { status: "none", fees: { fee_usd: "0" } });
    const run = await runCapabilityLive(ENGINE, OFFERING.app, {}, PRICING);
    expect(run).toMatchObject({ status: 422, response: { detail: "prompt is required" }, credits_charged: 0, credits_final: true });
  });

  it("says the cost isn't settled while the engine hasn't settled it", async () => {
    engine(() => Response.json({}, { headers: { "Livepeer-Job-Id": "job_3" } }), { status: "pending", fees: { fee_usd: null } });
    expect(await runCapabilityLive(ENGINE, OFFERING.app, {}, PRICING)).toMatchObject({ credits_charged: 0, credits_final: false });
  });

  it("names the job, whose cost can be asked for until it is settled, and says an exact amount where the owner pays", async () => {
    const owner = { creditsPerUsd: 100, default: 1, inDollars: true };
    engine(() => Response.json({}, { headers: { "Livepeer-Job-Id": "job_4" } }), { status: "pending", fees: { fee_usd: null } });
    expect(await runCapabilityLive(ENGINE, OFFERING.app, {}, owner)).toMatchObject({ job_id: "job_4", credits_final: false });
    vi.stubGlobal("fetch", vi.fn(async (input: URL | string) => (String(input).endsWith("/cost") ? Response.json({ status: "observed", fees: { fee_usd: "0.024021" } }) : Response.json({ id: "job_4", app: OFFERING.app }))));
    expect(await readRunCostById(ENGINE, "job_4", owner)).toEqual({ credits_charged: 2.4, credits_final: true });
    // Sold in credits, it is what its price of $0.024 comes to.
    expect(await readRunCostById(ENGINE, "job_4", { creditsPerUsd: 100, default: 1.25 })).toEqual({ credits_charged: 3, credits_final: true });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({}, { status: 404 })));
    expect(await readRunCostById(ENGINE, "someone-elses", owner)).toBeNull();
  });

  it("turns the engine's own refusals into words, with nothing charged", async () => {
    engine(() => Response.json({ code: "insufficient_funds" }, { status: 402 }));
    await expect(runCapabilityLive(ENGINE, OFFERING.app, {}, PRICING)).rejects.toThrow("There isn’t enough in your balance for this, so nothing was sent or charged.");
  });
});

describe("readAnswer", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);

  it("reads JSON as JSON and text as text", () => {
    expect(readAnswer({ content_type: "application/json", body: bytes('{"a":1}') })).toEqual({ a: 1 });
    expect(readAnswer({ content_type: "text/plain; charset=utf-8", body: bytes("ok") })).toBe("ok");
    expect(readAnswer({ content_type: "application/json", body: bytes("not json") })).toBe("not json");
  });

  it("describes an answer that isn't text, or is too large to show", () => {
    expect(readAnswer({ content_type: "image/png", body: new Uint8Array(10) })).toEqual({ content_type: "image/png", size_bytes: 10 });
    expect(readAnswer({ content_type: "application/json", body: new Uint8Array(300 * 1024) })).toEqual({ content_type: "application/json", size_bytes: 300 * 1024 });
  });
});

describe("runCapability on the network", () => {
  it("refuses a caller with no key of their own, and never answers with a sample", async () => {
    engine(() => Response.json({}));
    const api = createApiClient({ engine: { url: ENGINE.url }, env: {}, provider: createMockProvider() });
    await expect(api.runCapability(OFFERING.app, { prompt: "x" })).rejects.toBeInstanceOf(NotAvailable);
  });

  it("runs with the person's key and says the answer is live", async () => {
    engine(() => Response.json({ ok: true }, { headers: { "Livepeer-Job-Id": "job_4" } }));
    const api = createApiClient({ engine: { url: ENGINE.url }, builderKey: ENGINE.token, env: {}, provider: createMockProvider(), pricing: PRICING });
    const run = await api.runCapability(OFFERING.app, { prompt: "x" });
    expect(run.source).toBe("live");
    expect(run.data.response).toEqual({ ok: true });
  });

  it("refuses a body that isn't a JSON object before anything is sent", async () => {
    const calls = engine(() => Response.json({}));
    const api = createApiClient({ engine: { url: ENGINE.url }, builderKey: ENGINE.token, env: {}, provider: createMockProvider() });
    await expect(api.runCapability(OFFERING.app, ["x"])).rejects.toBeInstanceOf(NotAvailable);
    expect(calls.some((call) => call.url.endsWith("/v1/jobs"))).toBe(false);
  });

  it("refuses a model that is only sold as a session, which one request can't open", async () => {
    const app = "storyboard/fal-flux-schnell";
    const calls = engine(() => Response.json({}), undefined, { ...OFFERING, app: `${app}--8mp`, modes: ["persistent"], rate_high: { amount: "1", currency: "wei", unit: "fixed", price_usd: "0.024", source: "orchestrator", observed_at: "", observed_by: "" } });
    const api = createApiClient({ engine: { url: ENGINE.url }, builderKey: ENGINE.token, env: {}, provider: createMockProvider() });
    await expect(api.runCapability(app, { prompt: "x" })).rejects.toThrow(/make a picture or a video with it instead/);
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });
});
