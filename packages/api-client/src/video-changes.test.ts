import { readFile } from "node:fs/promises";
import path from "node:path";

import { memoryStorage } from "@livepeer/storage/memory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { knownProfile } from "./generation/session";
import { forgetStoredGenerations } from "./mock/store";
import { createApiClient, createMediaStore, createMockProvider, memoryGenerations, memoryUploadRecords, type GenerationRequest } from "./index";

const EDIT = "storyboard/fal-happywan-edit";
const RECAST = "storyboard/fal-h3-max-recast";
const user = { id: "usr_demo_adam", name: "Jo Rivera" };
/** 5.04 seconds, 1280 by 720, 24 frames a second. */
const fox = await readFile(path.join(import.meta.dirname, "../../../apps/web/public/samples/fox.mp4"));

function library() {
  const storage = memoryStorage();
  const records = memoryUploadRecords();
  const media = createMediaStore({ records, storage });
  return { storage, records, media };
}
async function add(api: ReturnType<typeof createApiClient>, storage: ReturnType<typeof memoryStorage>, name: string, type: string, bytes: Uint8Array): Promise<string> {
  const ticket = (await api.requestUpload({ kind: type.startsWith("video") ? "video" : "image", name, content_type: type, size_bytes: bytes.byteLength })).data;
  storage.put(ticket.url, bytes, type);
  return (await api.completeUpload(ticket.id)).data!.id;
}
const change = (app: string, more: Partial<GenerationRequest> = {}): GenerationRequest => ({ kind: "video", app, prompt: "Make it winter", aspect: "16:9", duration_seconds: null, resolution: "720p", ...more });
const refused = (code: string, words: string) => expect.objectContaining({ name: "InputRefused", code, message: expect.stringContaining(words) });

describe("a video in the library", () => {
  it("says how long it is, read from the file", async () => {
    const { storage, media } = library();
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, media, user, workspaceId: null, provider: createMockProvider() });
    const id = await add(api, storage, "fox.mp4", "video/mp4", fox);
    expect((await api.listMedia({ source: "upload" })).data[0]).toMatchObject({ id, duration_seconds: expect.closeTo(5.04, 1) });
    expect(await media.clipOf(id)).toMatchObject({ width: 1280, height: 720, fps: 24 });
  });

  it("is read when it is first asked about, if it was sent before files were read", async () => {
    const { storage, records, media } = library();
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, media, user, workspaceId: null, provider: createMockProvider() });
    const id = await add(api, storage, "fox.mp4", "video/mp4", fox);
    const record = (await records.findStoredMedia(id))!;
    await records.delete(record.id);
    await records.insert({ ...record, clip: null });
    expect((await media.find(id))?.clip).toBeNull();
    expect(await media.clipOf(id)).toMatchObject({ width: 1280 });
    expect((await media.find(id))?.clip).toMatchObject({ width: 1280 });
    expect(await media.clipOf("med_nothing")).toBeNull();
  });

  it("is still kept when nothing can be read of it", async () => {
    const { storage, media } = library();
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, media, user, workspaceId: null, provider: createMockProvider() });
    const id = await add(api, storage, "odd.webm", "video/webm", new Uint8Array([1, 2, 3]));
    expect(await media.clipOf(id)).toBeNull();
    await expect(api.quoteGeneration(change(EDIT, { source: id }))).rejects.toEqual(refused("input_unsuitable", "MP4 or MOV"));
  });
});

describe("changing one, on sample data", () => {
  beforeEach(forgetStoredGenerations);
  const setup = async () => {
    const { storage, media } = library();
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, media, user, workspaceId: null, provider: createMockProvider() });
    return { api, clip: await add(api, storage, "fox.mp4", "video/mp4", fox), face: await add(api, storage, "ada.jpg", "image/jpeg", new Uint8Array([1])) };
  };

  it("is refused before anything starts when the model can't take it, at the price and at the start alike", async () => {
    const { api } = await setup();
    const samples = (await api.listMedia({ kind: "video", source: "generation" })).data;
    const short = samples.find((item) => (item.duration_seconds ?? 5) < 5);
    if (short) await expect(api.quoteGeneration(change(RECAST, { source: short.id }))).rejects.toEqual(refused("input_unsuitable", "choose a longer one"));
    await expect(api.quoteGeneration(change(EDIT))).rejects.toEqual(refused("input_required", "how long it is"));
    await expect(api.quoteGeneration(change(EDIT, { source: "med_nothing" }))).rejects.toEqual(refused("input_not_found", "library"));
  });

  it("needs a photo to swap a person, and the video is never enough", async () => {
    const { api, clip, face } = await setup();
    await expect(api.createGeneration(change(RECAST, { source: clip }))).rejects.toEqual(refused("input_required", "photo"));
    await expect(api.quoteGeneration(change(RECAST, { source: face, references: [face] }))).rejects.toEqual(refused("input_wrong_kind", "has to be a video"));
    const made = (await api.createGeneration(change(RECAST, { source: clip, references: [face], prompt: "" }))).data;
    expect(made.inputs.map(({ role }) => role)).toEqual(["source", "reference"]);
  });
});

describe("changing one, on the network", () => {
  afterEach(() => vi.unstubAllGlobals());
  const SIZES: Record<string, string> = { "720p3s": "0.30", "720p13s": "1.30", "480p3s": "0.15", "480p6s": "0.30", "480p11s": "0.55" };

  it("is priced for the video given and the one made, and opens the size that covers both", async () => {
    const bodies: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: URL | string, init?: RequestInit) => {
      const at = new URL(String(url)).pathname;
      if (at === "/v1/offerings") return Response.json(Object.entries(SIZES).map(([size, usd]) => ({ app: `${EDIT}--${size}`, modes: ["persistent"], rate_low: null, rate_high: { amount: "1", currency: "wei", unit: "fixed", price_usd: usd, source: "orchestrator", observed_at: "", observed_by: "" }, rate_status: "available", stale: false, runner_count: 1, ready_count: 1, observed_at: "" })));
      if (at === "/v1/allowance") return Response.json({ allocation_id: "a", status: "active", granted: { amount: "9", currency: "USD" }, spent: { amount: "0", currency: "USD" }, available: { amount: "9", currency: "USD" } });
      if (at === "/v1/sessions") {
        bodies.push(String(init?.body));
        return Response.json({ id: "job-1", state: "open" }, { status: 201 });
      }
      return Response.json({ id: "job-1", state: "running" });
    }));
    const { storage, media } = library();
    const api = createApiClient({ env: {}, engine: { url: "https://engine.example" }, builderKey: "lpk_adam", user, workspaceId: null, generations: memoryGenerations(), media: { ...media, urlFor: async (id) => `https://files.example/${id}` }, origin: async () => "https://studio.example", describeProfile: async (app) => knownProfile(app, []), pricing: { creditsPerUsd: 100, default: 1 } });
    const clip = await add(api, storage, "fox.mp4", "video/mp4", fox);
    const quotes = await Promise.all((["480p", "720p"] as const).map(async (resolution) => (await api.quoteGeneration(change(EDIT, { source: clip, resolution }))).data.credits));
    // 5.04 seconds in and 5.04 out: a size of 6 seconds would be refused once it was paid for.
    expect(quotes).toEqual([55, 130]);
    await api.createGeneration(change(EDIT, { source: clip, resolution: "480p" }));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain(`${EDIT}--480p11s`);
  });
});
