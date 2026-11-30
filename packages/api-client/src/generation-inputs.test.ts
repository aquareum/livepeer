import { memoryStorage } from "@livepeer/storage/memory";
import { beforeEach, describe, expect, it } from "vitest";

import { forgetStoredGenerations } from "./mock/store";
import { InputRefused, createApiClient, createMediaStore, createMockProvider, memoryUploadRecords, type GenerationRequest, type MediaItem, type MediaStore } from "./index";

const provider = createMockProvider();
const adam = { id: "usr_demo_adam", name: "Adam Soffer" };

function setup() {
  const storage = memoryStorage();
  const media = createMediaStore({ records: memoryUploadRecords(), storage });
  return { media, storage };
}
const clientFor = (media: MediaStore, user = adam, workspaceId: string | null = null) => createApiClient({ env: { MOCK_ONLY: "1" }, media, user, workspaceId, provider });

/** Sends a file through the upload flow, as a client does before it names it in a request. */
async function upload(api: ReturnType<typeof clientFor>, storage: ReturnType<typeof memoryStorage>, kind: "image" | "video", name: string): Promise<MediaItem> {
  const type = kind === "image" ? "image/jpeg" : "video/mp4";
  const ticket = (await api.requestUpload({ kind, name, content_type: type, size_bytes: 2 })).data;
  storage.put(ticket.url, new Uint8Array([1, 2]), type);
  const item = (await api.completeUpload(ticket.id)).data;
  if (!item) throw new Error("upload not kept");
  return item;
}

const video = (app: string, more: Partial<GenerationRequest> = {}): GenerationRequest => ({ kind: "video", app, prompt: "The tide comes in under a low sun", aspect: "16:9", duration_seconds: 5, resolution: "720p", ...more });
const image = (more: Partial<GenerationRequest> = {}): GenerationRequest => ({ kind: "image", app: "image-edit", prompt: "Make the sky stormy", aspect: "1:1", duration_seconds: null, resolution: null, ...more });
const refused = (code: InputRefused["code"]) => expect.objectContaining({ name: "InputRefused", code });

describe("a generation's inputs", () => {
  beforeEach(forgetStoredGenerations);

  it("records a first and last frame by library id, and describes each for a tile", async () => {
    const { media, storage } = setup();
    const api = clientFor(media);
    const first = await upload(api, storage, "image", "quay at dawn.jpg");
    const last = await upload(api, storage, "image", "quay at dusk.jpg");
    const made = (await api.createGeneration(video("image-to-video", { first_frame: first.id, last_frame: last.id }))).data;
    expect(made.request).toMatchObject({ first_frame: first.id, last_frame: last.id });
    expect(made.inputs).toEqual([
      { role: "first_frame", media_id: first.id, kind: "image", title: "quay at dawn", image: `/api/media/${first.id}` },
      { role: "last_frame", media_id: last.id, kind: "image", title: "quay at dusk", image: `/api/media/${last.id}` },
    ]);
    expect((await api.getGeneration(made.id)).data?.inputs).toEqual(made.inputs);
  });

  it("records references, from an upload or from something made earlier, and takes three at most", async () => {
    const { media, storage } = setup();
    const api = clientFor(media);
    const mine = await upload(api, storage, "image", "the lighthouse.png");
    const poster = (await api.listMedia({ kind: "image", source: "generation" })).data[0]!;
    const made = (await api.createGeneration(video("image-to-video", { references: [mine.id, poster.id] }))).data;
    expect(made.request.references).toEqual([mine.id, poster.id]);
    expect(made.inputs.map((input) => [input.role, input.media_id])).toEqual([["reference", mine.id], ["reference", poster.id]]);
    await expect(api.createGeneration(video("image-to-video", { references: [mine.id, poster.id, mine.id, poster.id] }))).rejects.toEqual(refused("input_not_allowed"));
  });

  it("records the video to edit with one guide image", async () => {
    const { media, storage } = setup();
    const api = clientFor(media);
    const clip = await upload(api, storage, "video", "harbour walk.mp4");
    const guide = await upload(api, storage, "image", "gouache.jpg");
    const made = (await api.createGeneration(video("video-to-video", { source: clip.id, references: [guide.id] }), )).data;
    expect(made.request).toMatchObject({ source: clip.id, references: [guide.id] });
    expect(made.inputs[0]).toEqual({ role: "source", media_id: clip.id, kind: "video", title: "harbour walk", image: null });
    await expect(api.createGeneration(video("video-to-video", { source: clip.id, references: [guide.id, guide.id] }))).rejects.toEqual(refused("input_not_allowed"));
  });

  it("won't edit without a source, or with one of the wrong kind", async () => {
    const { media, storage } = setup();
    const api = clientFor(media);
    const clip = await upload(api, storage, "video", "harbour walk.mp4");
    const still = await upload(api, storage, "image", "harbour.jpg");
    await expect(api.createGeneration(video("video-to-video"))).rejects.toEqual(refused("input_required"));
    await expect(api.createGeneration(image())).rejects.toEqual(refused("input_required"));
    await expect(api.createGeneration(video("video-to-video", { source: still.id }))).rejects.toEqual(refused("input_wrong_kind"));
    await expect(api.createGeneration(image({ source: clip.id }))).rejects.toEqual(refused("input_wrong_kind"));
    await expect(api.createGeneration(video("image-to-video", { first_frame: clip.id }))).rejects.toEqual(refused("input_wrong_kind"));
    expect((await api.createGeneration(image({ source: still.id }))).data.inputs[0]).toMatchObject({ role: "source", kind: "image", media_id: still.id });
  });

  it("refuses an input the capability doesn't take", async () => {
    const { media, storage } = setup();
    const api = clientFor(media);
    const still = await upload(api, storage, "image", "harbour.jpg");
    await expect(api.createGeneration(video("text-to-video", { first_frame: still.id }))).rejects.toEqual(refused("input_not_allowed"));
    await expect(api.createGeneration(video("image-to-video", { source: still.id }))).rejects.toEqual(refused("input_not_allowed"));
    await expect(api.createGeneration(image({ source: still.id, last_frame: still.id }))).rejects.toEqual(refused("input_not_allowed"));
  });

  it("refuses an id that isn't in the caller's library, another person's or another account's included", async () => {
    const { media, storage } = setup();
    const api = clientFor(media);
    const theirs = await upload(clientFor(media, { id: "usr_other", name: "Someone Else" }), storage, "image", "private.jpg");
    await expect(api.createGeneration(video("image-to-video", { first_frame: theirs.id }))).rejects.toEqual(refused("input_not_found"));
    await expect(api.createGeneration(video("image-to-video", { references: ["med_nothing"] }))).rejects.toEqual(refused("input_not_found"));
    // A workspace's library is its own too.
    const mine = await upload(api, storage, "image", "mine.jpg");
    await expect(clientFor(media, adam, "wsp_northlight").createGeneration(video("image-to-video", { first_frame: mine.id }))).rejects.toEqual(refused("input_not_found"));
  });

  it("still takes an address, as the agent gives a character's portrait", async () => {
    const api = clientFor(setup().media);
    const made = (await api.createGeneration(video("image-to-video", { first_frame: "/characters/lumen.webp" }))).data;
    expect(made.inputs).toEqual([{ role: "first_frame", media_id: null, kind: "image", title: "First frame", image: "/characters/lumen.webp" }]);
  });

  it("leaves a job made from words alone with no inputs", async () => {
    const api = clientFor(setup().media);
    expect((await api.createGeneration(video("text-to-video"))).data.inputs).toEqual([]);
  });

  it("puts the result in the library with its source's still and a line on what it came from", async () => {
    const { media, storage } = setup();
    const api = clientFor(media);
    const still = await upload(api, storage, "image", "harbour.jpg");
    const made = (await api.createGeneration(image({ source: still.id }))).data;
    await new Promise((resolve) => setTimeout(resolve, 4000));
    expect((await api.getGeneration(made.id)).data?.state).toBe("succeeded");
    const kept = (await api.listMedia()).data.find((item) => item.id === `med_${made.id}`);
    expect(kept).toMatchObject({ image: `/api/media/${still.id}`, description: "Edited from harbour. Make the sky stormy" });
  }, 8000);
});
