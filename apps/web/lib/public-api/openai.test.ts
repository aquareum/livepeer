import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { EngineError, GenerationRefused, MOCK_ONLY_DEMO_KEY, createMockProvider, createOperatorClient, type ApiClient, type Generation, type GenerationRequest } from "@livepeer/api-client";
import { NextRequest } from "next/server";
import OpenAI, { toFile } from "openai";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** What the next client's functions answer instead of the sample ones. */
const instead: Partial<ApiClient> = {};
vi.mock("../api", async (original) => {
  const actual = await original<typeof import("../api")>();
  return { ...actual, apiFor: async (...given: Parameters<typeof actual.apiFor>) => ({ ...(await actual.apiFor(...given)), ...instead }) };
});

import { useTestDatabase } from "../data/testing";
import { media } from "../media";
import { fieldsOfForm, formatModels, modelFor, pictureInput, videoInput } from "./openai";
import { openAi } from "./openai-route";

useTestDatabase();
const files = mkdtempSync(path.join(tmpdir(), "openai-format-"));
beforeAll(() => {
  vi.stubEnv("MOCK_ONLY", "1");
  vi.stubEnv("DATA_DIR", files);
});
afterEach(() => Object.keys(instead).forEach((name) => delete instead[name as keyof ApiClient]));
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(files, { recursive: true });
});

const AT = "http://localhost/api/v1";
const LITE = "storyboard/fal-grok-imagine-lite-t2v";
const LITE_FROM_PICTURE = "storyboard/fal-grok-imagine-lite-i2v";
const FLUX = "storyboard/fal-flux-schnell";
const KONTEXT = "storyboard/fal-kontext-edit";
const RAY = "storyboard/fal-ray-32-t2v";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const ACCOUNT = { userId: "someone", workspaceId: null };

/** A request as it reaches the routes. */
const call = (url: string, init: RequestInit = {}) => {
  const request = new NextRequest(url, { ...init, ...(init.body ? { duplex: "half" } : {}) } as ConstructorParameters<typeof NextRequest>[1]);
  return openAi(request, request.nextUrl.pathname.split("/").slice(3));
};
const headers = { authorization: `Bearer ${MOCK_ONLY_DEMO_KEY}`, "content-type": "application/json" };
const post = (to: string, body: unknown, more: Record<string, string> = {}) => call(`${AT}/${to}`, { method: "POST", headers: { ...headers, ...more }, body: JSON.stringify(body) });

/** OpenAI's own library, with its address and key changed and nothing else. */
const openai = new OpenAI({ baseURL: AT, apiKey: MOCK_ONLY_DEMO_KEY, maxRetries: 0, fetch: ((url: string, init: RequestInit) => call(url, init)) as typeof fetch });

/** Has whatever is asked for be made at once, as given, and remembers what was asked. */
const making = (change: Partial<Generation> = {}) => {
  const asked: Array<{ request: GenerationRequest; reference: string | undefined }> = [];
  instead.createGeneration = async (request, reference) => {
    asked.push({ request, reference });
    return { source: "live", data: { id: "gen_1", state: "succeeded", progress: null, failure: null, media_id: null, image: null, video: null, inputs: [], request, credits_charged: 4, credits_final: true, created_at: "2026-12-27T12:00:00.000Z", ...change } as Generation };
  };
  return asked;
};
/** A picture that was made and is in storage. */
const keptPicture = () => media().keepMade(ACCOUNT, { generationId: "gen_1", kind: "image", app: FLUX, prompt: "A lighthouse", aspect: "1:1", bytes: JPEG, contentType: "image/jpeg" });
/** Gives the caller a library to keep files in. */
const withLibrary = () => {
  instead.requestUpload = async (request) => ({ source: "live", data: await media().requestUpload(ACCOUNT, request) });
  instead.completeUpload = async (id) => {
    const file = await media().completeUpload(ACCOUNT, id);
    return { source: "live", data: file as never };
  };
};
/** Offers these apps and no others. */
const offering = (...apps: string[]) => {
  instead.listOfferings = async () => ({ source: "live", data: apps.map((app) => ({ app, modes: ["persistent"] })) as never });
};

describe("OpenAI's own library", () => {
  it("lists the models with what each can do and costs, and reads one by its name", async () => {
    const { data } = await openai.models.list();
    const ids = data.map(({ id }) => id);
    expect(ids).toEqual(expect.arrayContaining([LITE, FLUX]));
    expect(ids).not.toContain("music");
    expect(await openai.models.retrieve(LITE)).toMatchObject({ id: LITE, object: "model", name: "Grok Imagine Lite", endpoint: "/videos", supported_sizes: expect.arrayContaining(["1280x720"]), price: { credits: expect.any(Number), for: { seconds: 5 } } });
    await expect(openai.models.retrieve("gpt-5")).rejects.toMatchObject({ status: 404, code: "model_not_found" });
    expect((await call(`${AT}/models/%E0%A4%A`)).status).toBe(404);
  });

  it("leaves out a model that needs two pictures, which this format can't send", async () => {
    offering("storyboard/fal-pixverse-transition", LITE);
    expect((await openai.models.list()).data.map(({ id }) => id)).toEqual([LITE]);
  });

  it("makes a picture, and is given both the file and its address", async () => {
    const { id } = await keptPicture();
    const asked = making({ media_id: id, image: `/api/media/${id}` });
    const made = await openai.images.generate({ prompt: "A lighthouse", size: "1024x1536", quality: "high" });
    expect(made).toMatchObject({ created: 1798372800, output_format: "jpeg", aspect_ratio: "9:16", cost: { credits: 4, final: true } });
    expect(made.data).toEqual([{ b64_json: Buffer.from(JPEG).toString("base64"), url: `http://localhost/api/media/${id}` }]);
    expect(asked[0]?.request).toMatchObject({ kind: "image", app: FLUX, aspect: "9:16" });
    expect((await openai.images.generate({ prompt: "A lighthouse", response_format: "url" })).data).toEqual([{ url: `http://localhost/api/media/${id}` }]);
    expect((await openai.images.generate({ prompt: "A lighthouse", response_format: "b64_json" })).data).toEqual([{ b64_json: expect.any(String) }]);
  });

  it("changes a picture sent as a file, which goes in the library", async () => {
    offering(FLUX, KONTEXT);
    withLibrary();
    const { id } = await keptPicture();
    const asked = making({ media_id: id, image: `/api/media/${id}` });
    await openai.images.edit({ prompt: "Make it dusk", image: await toFile(JPEG, "harbour.jpg", { type: "image/jpeg" }) });
    expect(asked[0]?.request).toMatchObject({ kind: "image", app: KONTEXT, source: expect.stringMatching(/^med_/) });
    expect(await media().find(asked[0]?.request.source ?? "")).toMatchObject({ title: "harbour", content_type: "image/jpeg", size_bytes: JPEG.byteLength });
  });

  it("makes a video, follows it, lists it and deletes it", async () => {
    const video = await openai.videos.create({ model: LITE as never, prompt: "A harbour at dawn", seconds: "4", size: "720x1280" });
    expect(video).toMatchObject({ object: "video", model: LITE, status: "queued", progress: 0, seconds: "4", size: "720x1280", error: null });
    expect(await openai.videos.retrieve(video.id)).toMatchObject({ id: video.id });
    expect((await openai.videos.list({ limit: 1 })).data[0]).toMatchObject({ id: video.id });
    await expect(openai.videos.downloadContent(video.id)).rejects.toMatchObject({ status: 400, code: "video_not_ready" });
    expect(await openai.videos.delete(video.id)).toEqual({ id: video.id, object: "video.deleted", deleted: true });
    expect(await openai.videos.retrieve(video.id)).toMatchObject({ status: "failed", error: { code: "cancelled" } });
    // It ended with no file, so there is nothing left to delete.
    await expect(openai.videos.delete(video.id)).rejects.toMatchObject({ status: 404, code: "result_missing" });
  });

  it("starts a video from a picture with the same model's other form", async () => {
    offering(LITE, LITE_FROM_PICTURE);
    withLibrary();
    const asked = making();
    await openai.videos.create({ model: LITE as never, prompt: "It pulls away", input_reference: await toFile(JPEG, "boat.jpg", { type: "image/jpeg" }) });
    await openai.videos.create({ model: LITE as never, prompt: "It pulls away", input_reference: { image_url: "https://pictures.example/boat.jpg" } });
    expect(asked.map(({ request }) => [request.app, request.first_frame])).toEqual([
      [LITE_FROM_PICTURE, expect.stringMatching(/^med_/)],
      [LITE_FROM_PICTURE, "https://pictures.example/boat.jpg"],
    ]);
  });
});

describe("downloading a video", () => {
  it("leads to the file on storage", async () => {
    const { id } = await media().keepMade(ACCOUNT, { generationId: "gen_2", kind: "video", app: LITE, prompt: "A harbour", aspect: "16:9", bytes: JPEG, contentType: "video/mp4" });
    instead.getGeneration = async () => ({ source: "live", data: { id: "gen_2", state: "succeeded", media_id: id, request: { kind: "video" } } as Generation });
    const answer = await call(`${AT}/videos/gen_2/content`, { headers });
    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toMatch(/^\/api\/storage\/generated\/gen_2\?/);
  });
});

describe("who may ask", () => {
  it("shows the models to anyone, and does nothing else without a key", async () => {
    expect((await call(`${AT}/models`)).status).toBe(200);
    expect((await call(`${AT}/videos`)).status).toBe(401);
    expect((await call(`${AT}/videos`, { headers: { cookie: "session=anything" } })).status).toBe(401);
    expect((await call(`${AT}/models`, { headers: { authorization: "Bearer lpi_nobody" } })).status).toBe(401);
  });
});

describe("never paying twice", () => {
  const failing = async (cause: Error, more: Record<string, string> = {}) => {
    instead.createGeneration = async () => {
      throw cause;
    };
    const answer = await post("videos", { model: LITE, prompt: "x" }, more);
    return [answer.status, answer.headers.get("x-should-retry")];
  };

  it("invites a second try only when nothing started, or the request has a name", async () => {
    expect(await failing(new EngineError(504, "timeout", "No answer"))).toEqual([424, "false"]);
    expect(await failing(new EngineError(504, "timeout", "No answer"), { "idempotency-key": "one" })).toEqual([504, "true"]);
    expect(await failing(new GenerationRefused("busy", "Busy"))).toEqual([503, "true"]);
    expect(await failing(new GenerationRefused("operation_ref_conflict", "Used"), { "idempotency-key": "one" })).toEqual([422, "false"]);
  });

  it("lets go of a picture it kept only when nothing started", async () => {
    offering(LITE, LITE_FROM_PICTURE);
    withLibrary();
    const removed = vi.fn(async () => ({ source: "live" as const, data: true }));
    instead.deleteMedia = removed;
    const send = async (cause: Error) => {
      instead.createGeneration = async () => {
        throw cause;
      };
      return (await post("videos", { model: LITE, prompt: "x", input_reference: `data:image/jpeg;base64,${Buffer.from(JPEG).toString("base64")}` })).status;
    };
    expect(await send(new EngineError(504, "timeout", "No answer"))).toBe(424);
    expect(removed).not.toHaveBeenCalled();
    expect(await send(new GenerationRefused("insufficient_credits", "Not enough"))).toBe(402);
    expect(removed).toHaveBeenCalledWith(expect.stringMatching(/^med_/));
  });

  it("passes the name on, so the same request is made once", async () => {
    const asked = making();
    await post("videos", { model: LITE, prompt: "x" }, { "idempotency-key": "order-7" });
    expect(asked[0]?.reference).toBe("order-7");
    const upload = vi.fn();
    instead.requestUpload = upload;
    const picture = `data:image/jpeg;base64,${Buffer.from(JPEG).toString("base64")}`;
    expect((await post("videos", { prompt: "x", input_reference: picture }, { "idempotency-key": "two words" })).status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });

  it("says why a picture failed, and doesn't have it made again", async () => {
    making({ state: "failed", failure: { code: "failed", message: "It didn’t work. What it cost was given back." } });
    const answer = await post("images/generations", { prompt: "x" });
    expect([answer.status, await answer.json()]).toEqual([424, { error: { type: "server_error", param: null, code: "failed", message: "It didn’t work. What it cost was given back." } }]);
  });
});

describe("what is refused, before anything starts or is kept", () => {
  it("names the input at fault and what to send", async () => {
    const asked = making();
    const upload = vi.fn();
    instead.requestUpload = upload;
    const refusals: Array<[string, Record<string, unknown>, string]> = [
      ["videos", { model: RAY, prompt: "x", seconds: "8" }, "seconds"],
      ["videos", { model: LITE, prompt: "x", size: "1024x1792" }, "size"],
      ["videos", { model: LITE, prompt: "x", loop: true }, "loop"],
      ["videos", { model: LITE }, "prompt"],
      ["videos", { model: FLUX, prompt: "x" }, "model"],
      ["videos", { model: RAY, prompt: "x", input_reference: "http://pictures.example/a.jpg" }, "input_reference"],
      ["videos", { model: "storyboard/fal-veo-t2v", prompt: "x", seconds: "4", aspect_ratio: "1:1" }, "aspect_ratio"],
      // Kling has no version that starts from a picture.
      ["videos", { model: "storyboard/fal-minimax-h3-t2v", prompt: "x", input_reference: `data:image/jpeg;base64,${Buffer.from(JPEG).toString("base64")}` }, "model"],
      ["images/generations", { prompt: "x", n: 2 }, "n"],
      ["images/generations", { prompt: "x", stream: true }, "stream"],
      ["images/edits", { prompt: "x" }, "image"],
    ];
    for (const [to, body, param] of refusals) {
      const answer = await post(to, body);
      expect([to, param, answer.status, ((await answer.json()) as { error: { param: string } }).error.param]).toEqual([to, param, 400, param]);
    }
    expect(asked).toEqual([]);
    expect(upload).not.toHaveBeenCalled();
  });

  it("turns away a request larger than the largest picture", async () => {
    const answer = await post("images/edits", { prompt: "x", image: `data:image/png;base64,${"A".repeat(30 * 1024 * 1024)}` });
    expect(answer.status).toBe(413);
  });
});

describe("requests put into this instance's words", () => {
  const usual = { seconds: [5, 10], resolutions: ["720p" as const], aspects: ["16:9" as const] };
  const models = formatModels([RAY, LITE, FLUX, KONTEXT, "text-to-video", "image-to-video", "music", "video-to-video"].map((app) => ({ app })), usual);

  it("has only models that make a picture or a video from words or a picture", () => {
    expect(models.map(({ id }) => id)).toEqual([FLUX, RAY, LITE, KONTEXT, "text-to-video", "image-to-video"]);
  });

  it("uses the first model for the work when none is named", () => {
    expect(modelFor(undefined, "image", false, models).id).toBe(FLUX);
    expect(modelFor(undefined, "image", true, models).id).toBe(KONTEXT);
    // A better model is listed first, but a request that names none keeps the usual one's price and sizes.
    expect(modelFor(undefined, "video", false, models).id).toBe(LITE);
    expect(modelFor(undefined, "video", false, models.filter(({ id }) => id !== LITE)).id).toBe(RAY);
    expect(modelFor("text-to-video", "video", true, models).id).toBe("image-to-video");
  });

  it("takes a video's settings in either of the ways they are written", () => {
    expect(videoInput({ model: LITE, prompt: "x", seconds: 8, size: "1920x1080" }, null, models)).toMatchObject({ aspect: "16:9", resolution: "1080p", duration_seconds: 8 });
    expect(videoInput({ model: LITE, prompt: "x", duration: "8s", aspect_ratio: "9:16", resolution: "1080p" }, null, models)).toMatchObject({ aspect: "9:16", resolution: "1080p", duration_seconds: 8 });
    expect(videoInput({ prompt: "x" }, null, models)).toMatchObject({ app: LITE, aspect: "16:9", resolution: "720p", duration_seconds: 5 });
  });

  it("takes a picture's size as its shape", () => {
    expect(["1024x1024", "1536x1024", "1024x1536", "auto"].map((size) => pictureInput({ prompt: "x", size }, null, models).aspect)).toEqual(["1:1", "16:9", "9:16", "1:1"]);
  });

  it("reads a form as it reads JSON", () => {
    const form = new FormData();
    form.append("prompt", "x");
    form.append("image[]", "a");
    form.append("image[]", "b");
    form.append("input_reference[image_url]", "https://pictures.example/a.jpg");
    expect(fieldsOfForm(form)).toEqual({ prompt: "x", image: ["a", "b"], input_reference: { image_url: "https://pictures.example/a.jpg" } });
  });
});

describe("who a request is for", () => {
  it("is `user`, with a shared key", async () => {
    const asked = making();
    const { data: key } = await createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing: { creditsPerUsd: 100, default: 1 } }).createSharedApiKey({ label: "Website", budget: { amount: "5", currency: "USD" }, madeBy: "usr_sam" });
    const make = (user: unknown, secret: string = key.secret) => post("videos", { model: LITE, prompt: "A harbour at dawn", user }, { authorization: `Bearer ${secret}` });
    expect((await make("team-1")).status).toBe(200);
    // Apps written for OpenAI may send anything in it, so what can't be an id stops nothing.
    expect((await make("Ada Lovelace")).status).toBe(200);
    expect((await make("team-1", MOCK_ONLY_DEMO_KEY)).status).toBe(200);
    expect(asked.map(({ request }) => request.customer)).toEqual(["team-1", undefined, undefined]);
  });
});
