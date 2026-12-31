import { createFalClient } from "@fal-ai/client";
import { MOCK_ONLY_DEMO_KEY, createMockProvider, createOperatorClient, type ApiClient, type Generation } from "@livepeer/api-client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** What the next client's functions answer instead of the sample ones. */
const instead: Partial<ApiClient> = {};
vi.mock("../api", async (original) => {
  const actual = await original<typeof import("../api")>();
  return { ...actual, apiFor: async (...given: Parameters<typeof actual.apiFor>) => ({ ...(await actual.apiFor(...given)), ...instead }) };
});

import { GET, POST, PUT } from "../../app/api/fal/[...path]/route";
import { useTestDatabase } from "../data/testing";
import { appForModel, falCall, falPath, generationInput } from "./fal";

useTestDatabase();
beforeAll(() => vi.stubEnv("MOCK_ONLY", "1"));
afterAll(() => vi.unstubAllEnvs());

const VIDEO = "xai/grok-imagine-video/v1.5/lite/text-to-video";
const AT = "http://localhost/api/fal";

/** A request as it reaches the route. */
const call = (url: string, init: RequestInit = {}) => {
  const request = new NextRequest(url, init as ConstructorParameters<typeof NextRequest>[1]);
  const handler = { GET, POST, PUT }[request.method as "GET" | "POST" | "PUT"];
  return handler(request, { params: Promise.resolve({ path: request.nextUrl.pathname.split("/").slice(3) }) });
};
const submit = (init: RequestInit = {}, query = "") => call(`${AT}/${VIDEO}${query}`, { method: "POST", headers: { authorization: `Key ${MOCK_ONLY_DEMO_KEY}` }, body: JSON.stringify({ prompt: "A harbour at dawn" }), ...init });

/** fal's own library, told where to send its requests as docs/switching-from-fal.md says to. */
const fal = createFalClient({ credentials: MOCK_ONLY_DEMO_KEY, proxyUrl: { url: `${AT}/proxy`, when: "always" }, retry: { maxRetries: 0 }, fetch: ((url: string, init: RequestInit) => call(url, init)) as typeof fetch });

/** Has what is made end as given, as soon as it is asked about. */
const ending = (change: Partial<Generation>) => {
  instead.getGeneration = async (id) => ({ source: "live", data: { id, state: "succeeded", failure: null, image: null, video: null, request: { kind: "video", prompt: "A harbour at dawn" }, credits_charged: 0, credits_final: true, ...change } as Generation });
  return () => delete instead.getGeneration;
};

describe("fal's own library", () => {
  it("makes a video, and is given its address", async () => {
    const back = ending({ video: "/api/media/med_1" });
    const states: string[] = [];
    const made = await fal.subscribe(VIDEO, { input: { prompt: "A harbour at dawn", duration: 5, aspect_ratio: "9:16" }, onQueueUpdate: ({ status }) => states.push(status) });
    expect(made).toEqual({ data: { video: { url: "http://localhost/api/media/med_1" } }, requestId: expect.stringMatching(/^gen_/) });
    expect(states).toEqual(["COMPLETED"]);
    back();
  });

  it("makes a picture", async () => {
    const back = ending({ image: "/api/media/med_2", request: { kind: "image", prompt: "A lighthouse" } as Generation["request"] });
    expect((await fal.subscribe("fal-ai/flux/schnell", { input: { prompt: "A lighthouse", image_size: "portrait_16_9", seed: 7 } })).data).toEqual({ images: [{ url: "http://localhost/api/media/med_2" }], prompt: "A lighthouse" });
    back();
  });

  it("is told why one failed", async () => {
    const back = ending({ state: "failed", failure: { code: "failed", message: "It didn’t work. What it cost was given back." } });
    await expect(fal.subscribe(VIDEO, { input: { prompt: "x" } })).rejects.toMatchObject({ status: 500, message: "It didn’t work. What it cost was given back." });
    back();
  });

  it("cancels one that is waiting", async () => {
    const { request_id: requestId } = await fal.queue.submit(VIDEO, { input: { prompt: "x" } });
    await fal.queue.cancel(VIDEO, { requestId });
    expect(await fal.queue.status(VIDEO, { requestId })).toMatchObject({ status: "COMPLETED", error_type: "cancelled" });
  });

  it("is told plainly about what isn't taken here", async () => {
    await expect(fal.run(VIDEO, { input: { prompt: "x" } })).rejects.toMatchObject({ status: 501, message: expect.stringContaining("subscribe") });
    await expect(fal.queue.submit(VIDEO, { input: { prompt: "x" }, webhookUrl: "https://app.example" })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("Nothing was started") });
    await expect(fal.storage.upload(new Blob(["x"], { type: "image/png" }))).rejects.toMatchObject({ status: 501, message: expect.stringContaining("https link") });
  });
});

describe("the address itself", () => {
  it("answers a submit with addresses to ask at, which work", async () => {
    const queued = (await (await submit()).json()) as { request_id: string; status_url: string; response_url: string };
    expect(queued).toMatchObject({ status: "IN_QUEUE", queue_position: 0, response_url: `${AT}/xai/grok-imagine-video/requests/${queued.request_id}` });
    const headers = { authorization: `Key ${MOCK_ONLY_DEMO_KEY}` };
    expect((await call(queued.status_url, { headers })).status).toBe(200);
    // Too early is a 400, which no library asks again after.
    expect((await call(queued.response_url, { headers })).status).toBe(400);
  });

  it("takes an API key and never a browser's cookie", async () => {
    expect((await submit({ headers: { cookie: "session=anything" } })).status).toBe(401);
    expect((await submit({ headers: { authorization: "Key lpi_nobody" } })).status).toBe(401);
  });

  it("starts nothing when a webhook is named", async () => {
    const createGeneration = vi.fn();
    instead.createGeneration = createGeneration;
    expect((await submit({}, "?fal_webhook=https://app.example")).status).toBe(422);
    expect(createGeneration).not.toHaveBeenCalled();
    delete instead.createGeneration;
  });

  it("never invites a second try at something that may have started, and does when it didn't", async () => {
    const { EngineError, GenerationRefused } = await import("@livepeer/api-client");
    const answers = async (cause: Error) => {
      instead.createGeneration = async () => { throw cause; };
      const { status } = await submit();
      delete instead.createGeneration;
      return status;
    };
    expect(await answers(new EngineError(504, "timeout", "No answer"))).toBe(500);
    expect(await answers(new GenerationRefused("busy", "Busy"))).toBe(503);
    expect(await answers(new GenerationRefused("too_many_in_progress", "Four already"))).toBe(429);
    expect(await answers(new GenerationRefused("insufficient_credits", "Not enough"))).toBe(402);
  });
});

describe("a fal request as one of ours", () => {
  it("is read from the path, or from the address a library names", () => {
    expect(falPath(["proxy"], `https://queue.fal.run/${VIDEO}?x=1`).join("/")).toBe(VIDEO);
    expect(() => falPath([], "https://queue.fal.run.evil.example/a/b")).toThrow("Only fal's queue");
    expect(falCall("GET", ["fal-ai", "flux", "requests", "gen_1", "status"])).toEqual({ do: "status", id: "gen_1", model: "fal-ai/flux" });
    for (const path of [["fal-ai"], ["fal-ai", "flux", "requests"], ["fal-ai", "flux", "requests", "gen_1", "status", "stream"]]) expect(falCall("GET", path)).toBeNull();
  });

  it("names the models there are when it has none by that name", () => {
    expect(appForModel(VIDEO, new Set(["storyboard/fal-grok-imagine-lite-t2v"]))).toBe("storyboard/fal-grok-imagine-lite-t2v");
    // Known here, and switched off by this instance.
    expect(() => appForModel(VIDEO, new Set(["storyboard/fal-flux-schnell"]))).toThrow("There is: fal-ai/flux/schnell.");
  });

  it("keeps to what shapes the result, and refuses what it can't keep to", () => {
    const ray = "storyboard/fal-ray-32-t2v";
    expect(generationInput(ray, { prompt: "x", duration: "5s", resolution: "1080p", aspect_ratio: "9:16" })).toMatchObject({ kind: "video", app: ray, aspect: "9:16", duration_seconds: 5, resolution: "1080p" });
    expect(() => generationInput(ray, { prompt: "x", duration: "10s" })).toThrow("The nearest is 5");
    expect(() => generationInput(ray, { prompt: "x", resolution: "480p" })).toThrow("The nearest is 720p");
    // Kling makes 480 and 1080 lines: its larger when none is named, and never less than was asked for.
    const kling = "storyboard/fal-kling-45-t2v";
    expect(generationInput(kling, { prompt: "x" })).toMatchObject({ resolution: "1080p" });
    expect(() => generationInput(kling, { prompt: "x", resolution: "720p" })).toThrow("The nearest is 1080p");
    const flux = "storyboard/fal-flux-schnell";
    for (const input of [{ num_images: 4 }, { image_size: "landscape_4_3" }, { image_size: { width: 512, height: 512 } }]) expect(() => generationInput(flux, { prompt: "x", ...input })).toThrow("Nothing was started");
    expect(() => generationInput(flux, { prompt: " " })).toThrow("prompt");
  });

  it("hands a picture on by its link, and by nothing else", () => {
    const image_url = "https://files.example/a.jpg";
    expect(generationInput("storyboard/fal-grok-imagine-lite-i2v", { prompt: "x", image_url })).toMatchObject({ first_frame: image_url });
    expect(generationInput("storyboard/fal-kontext-edit", { prompt: "x", image_url })).toMatchObject({ kind: "image", source: image_url });
    const turn = "storyboard/fal-pixverse-transition";
    expect(generationInput(turn, { prompt: "x", first_image_url: image_url, end_image_url: "https://files.example/b.jpg" })).toMatchObject({ kind: "video", first_frame: image_url, last_frame: "https://files.example/b.jpg" });
    expect(() => generationInput(turn, { prompt: "x", first_image_url: image_url })).toThrow("Send end_image_url as an https link");
    for (const bad of [undefined, "data:image/png;base64,AAAA", "med_someone_elses", "/api/media/med_1"]) expect(() => generationInput("storyboard/fal-kontext-edit", { prompt: "x", image_url: bad })).toThrow("https link");
  });
});

describe("who a request is for", () => {
  it("is in a header, and only with a shared key", async () => {
    const { data: key } = await createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing: { creditsPerUsd: 100, default: 1 } }).createSharedApiKey({ label: "Website", budget: { amount: "5", currency: "USD" }, madeBy: "usr_sam" });
    const asked: Array<string | undefined> = [];
    instead.createGeneration = async (request) => {
      asked.push(request.customer);
      return { source: "live", data: { id: "gen_1", state: "queued", failure: null, request } as Generation };
    };
    const make = (secret: string, customer: string) => submit({ headers: { authorization: `Key ${secret}`, "x-customer-id": customer } });
    expect((await make(key.secret, "team-1")).status).toBe(200);
    expect((await make(key.secret, "Ada Lovelace")).status).toBe(400);
    const refused = await make(MOCK_ONLY_DEMO_KEY, "team-1");
    expect([refused.status, ((await refused.json()) as { error_type: string }).error_type]).toEqual([400, "shared_key_required"]);
    expect(asked).toEqual(["team-1"]);
    delete instead.createGeneration;
  });
});
