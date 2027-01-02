import { memoryStorage } from "@livepeer/storage/memory";
import { describe, expect, it } from "vitest";

import { MAX_PICTURES, createApiClient, createCharacters, createMediaStore, createMockProvider, memoryCharacterStore, memoryUploadRecords, picturesOver, type CharacterInput } from "./index";

const ADAM = "usr_adam";
const RAE = "usr_rae";
const bytes = new Uint8Array([9, 8, 7, 6]);
const wren = (extra: Partial<CharacterInput> = {}): CharacterInput => ({ name: "Wren", tagline: "A night courier.", description: "Rides the last tram.", greeting: "Where to?", look: "A wiry woman in a yellow rain cape.", visibility: "private", mature: false, ...extra });

/** An instance's files and characters over memory, with ways to put a picture in each place one can come from. */
function open() {
  let clock = Date.parse("2026-12-05T09:00:00Z");
  const now = () => (clock += 1000);
  const storage = memoryStorage();
  const media = createMediaStore({ records: memoryUploadRecords(), storage, now });
  const store = memoryCharacterStore();
  const characters = createCharacters({ store, pictures: picturesOver(media), now });
  const sent = async (userId: string, purpose: "library" | "character", kind: "image" | "video" = "image"): Promise<string> => {
    const type = kind === "image" ? "image/jpeg" : "video/mp4";
    const ticket = await media.requestUpload({ userId, workspaceId: null }, { kind, name: "face.jpg", content_type: type, size_bytes: bytes.byteLength, purpose });
    storage.put(ticket.url, bytes, type);
    return (await media.completeUpload({ userId, workspaceId: null }, ticket.id))?.id ?? "";
  };
  let made = 0;
  const drawn = async (userId: string): Promise<string> => (await media.keepMade({ userId, workspaceId: null }, { generationId: `gen_${(made += 1)}`, kind: "image", app: "flux", prompt: "Wren in the rain", aspect: "1:1", bytes, contentType: "image/png" })).id;
  return { characters, media, store, sent, drawn };
}

describe("a character's pictures", () => {
  it("keeps a picture sent for a character out of the library, and shows it as the portrait", async () => {
    const { characters, media, sent } = open();
    const face = await sent(ADAM, "character");
    expect(await media.list({ userId: ADAM, workspaceId: null })).toEqual([]);
    const made = await characters.create(ADAM, wren({ picture_ids: [face], rights_confirmed: true }));
    expect(made.image).toBe(`/api/media/${face}`);
    expect(made.pictures).toEqual([{ id: face, url: `/api/media/${face}` }]);
    expect((await characters.get(ADAM, made.slug))?.pictures).toHaveLength(1);
  });

  it("takes only pictures, and only for a character", async () => {
    const { media } = open();
    await expect(media.requestUpload({ userId: ADAM, workspaceId: null }, { kind: "video", name: "walk.mp4", content_type: "video/mp4", size_bytes: 4, purpose: "character" })).rejects.toMatchObject({ code: "unsupported_type" });
  });

  it("asks for the tick with the first picture, and not again while there are pictures", async () => {
    const { characters, sent, store } = open();
    const [one, two] = [await sent(ADAM, "character"), await sent(ADAM, "character")];
    await expect(characters.create(ADAM, wren({ picture_ids: [one] }))).rejects.toMatchObject({ code: "rights_needed" });
    const made = await characters.create(ADAM, wren());
    await expect(characters.update(ADAM, made.slug, { picture_ids: [one] })).rejects.toMatchObject({ code: "rights_needed" });
    await characters.update(ADAM, made.slug, { picture_ids: [one], rights_confirmed: true });
    expect((await store.findBySlug(made.slug))?.rightsConfirmedAt).not.toBeNull();
    expect((await characters.update(ADAM, made.slug, { picture_ids: [two, one] }))?.pictures.map((picture) => picture.id)).toEqual([two, one]);
    // With none left the tick is forgotten, so the next picture asks again.
    await characters.update(ADAM, made.slug, { picture_ids: [] });
    expect((await store.findBySlug(made.slug))?.rightsConfirmedAt).toBeNull();
  });

  it("refuses a fifth picture, someone else's file, a video and a file that is gone", async () => {
    const { characters, sent, drawn } = open();
    const five = await Promise.all(Array.from({ length: MAX_PICTURES + 1 }, () => drawn(ADAM)));
    await expect(characters.create(ADAM, wren({ picture_ids: five, rights_confirmed: true }))).rejects.toMatchObject({ code: "invalid" });
    for (const id of [await sent(RAE, "character"), await sent(ADAM, "library", "video"), "med_nothing"]) {
      await expect(characters.create(ADAM, wren({ picture_ids: [id], rights_confirmed: true }))).rejects.toMatchObject({ code: "invalid" });
    }
    // The same picture twice is one picture.
    expect((await characters.create(ADAM, wren({ picture_ids: [five[0] ?? "", five[0] ?? ""], rights_confirmed: true }))).pictures).toHaveLength(1);
  });

  it("lets a shared character carry only pictures made here, whichever comes first", async () => {
    const { characters, sent, drawn } = open();
    const [photo, fromLibrary, made] = [await sent(ADAM, "character"), await sent(ADAM, "library"), await drawn(ADAM)];
    for (const id of [photo, fromLibrary]) {
      await expect(characters.create(ADAM, wren({ visibility: "public", picture_ids: [id], rights_confirmed: true }))).rejects.toMatchObject({ code: "photo_private" });
    }
    const shared = await characters.create(ADAM, wren({ visibility: "public", picture_ids: [made], rights_confirmed: true }));
    expect((await characters.get(RAE, shared.slug))?.image).toBe(`/api/media/${made}`);
    await expect(characters.update(ADAM, shared.slug, { picture_ids: [made, photo] })).rejects.toMatchObject({ code: "photo_private" });

    const mine = await characters.create(ADAM, wren({ picture_ids: [photo], rights_confirmed: true }));
    await expect(characters.update(ADAM, mine.slug, { visibility: "public" })).rejects.toMatchObject({ code: "photo_private" });
    expect((await characters.update(ADAM, mine.slug, { visibility: "public", picture_ids: [made] }))?.visibility).toBe("public");
  });

  it("gives a character for adults only no pictures, in either direction", async () => {
    const { characters, drawn } = open();
    const made = await drawn(ADAM);
    await expect(characters.create(ADAM, wren({ mature: true, picture_ids: [made], rights_confirmed: true }))).rejects.toMatchObject({ code: "no_pictures_for_adults" });
    const plain = await characters.create(ADAM, wren({ picture_ids: [made], rights_confirmed: true }));
    await expect(characters.update(ADAM, plain.slug, { mature: true })).rejects.toMatchObject({ code: "no_pictures_for_adults" });
    expect((await characters.update(ADAM, plain.slug, { mature: true, picture_ids: [] }))?.mature).toBe(true);
  });

  it("removes a picture's file when the character lets go of it, and leaves the library alone", async () => {
    const { characters, media, sent, drawn } = open();
    const [photo, made] = [await sent(ADAM, "character"), await drawn(ADAM)];
    const wrenMade = await characters.create(ADAM, wren({ picture_ids: [photo, made], rights_confirmed: true }));
    await characters.update(ADAM, wrenMade.slug, { picture_ids: [made] });
    expect(await media.find(photo)).toBeNull();
    expect(await media.find(made)).not.toBeNull();

    const second = await sent(ADAM, "character");
    await characters.update(ADAM, wrenMade.slug, { picture_ids: [made, second] });
    expect(await characters.remove(ADAM, wrenMade.slug)).toBe(true);
    expect(await media.find(second)).toBeNull();
    expect((await media.list({ userId: ADAM, workspaceId: null })).map((file) => file.id)).toEqual([made]);
  });

  it("deletes a person's character pictures with their account", async () => {
    const { characters, media, sent } = open();
    const photo = await sent(ADAM, "character");
    await characters.create(ADAM, wren({ picture_ids: [photo], rights_confirmed: true }));
    expect(await media.forget(ADAM)).toEqual({ removed: 1, left: [] });
    expect(await characters.forget(ADAM)).toBe(1);
    expect(await media.find(photo)).toBeNull();
  });
});

describe("a character's pictures through the client", () => {
  const provider = createMockProvider();
  const user = { id: ADAM, name: "Jo Rivera" };

  it("takes a library picture off a kept character when it is deleted from the library", async () => {
    const { characters, media, drawn } = open();
    const api = createApiClient({ env: {}, media, characters, user, provider });
    const [first, second] = [await drawn(ADAM), await drawn(ADAM)];
    const made = (await api.createCharacter(wren({ picture_ids: [first, second], rights_confirmed: true }))).data;
    expect(made.image).toBe(`/api/media/${first}`);
    expect((await api.deleteMedia(first)).data).toBe(true);
    expect((await api.getCharacter(made.slug)).data?.pictures.map((picture) => picture.id)).toEqual([second]);
  });

  it("holds the sample characters to the same rules in mock-only mode", async () => {
    const { media, storage } = (() => {
      const storage = memoryStorage();
      return { storage, media: createMediaStore({ records: memoryUploadRecords(), storage }) };
    })();
    const api = createApiClient({ env: { MOCK_ONLY: "1" }, media, user, provider });
    const ticket = (await api.requestUpload({ kind: "image", name: "face.jpg", content_type: "image/jpeg", size_bytes: 4, purpose: "character" })).data;
    storage.put(ticket.url, bytes, "image/jpeg");
    const photo = (await api.completeUpload(ticket.id)).data?.id ?? "";
    expect((await api.listMedia({ source: "upload" })).data).toEqual([]);

    await expect(api.createCharacter(wren({ picture_ids: [photo] }))).rejects.toMatchObject({ code: "rights_needed" });
    await expect(api.createCharacter(wren({ visibility: "public", picture_ids: [photo], rights_confirmed: true }))).rejects.toMatchObject({ code: "photo_private" });
    const made = (await api.createCharacter(wren({ picture_ids: [photo], rights_confirmed: true }))).data;
    expect(made.image).toBe(`/api/media/${photo}`);

    // A picture from the sample library counts as made here, so it can be shared.
    const sample = (await api.listMedia({ kind: "image" })).data.find((item) => item.image !== null);
    expect(sample).toBeDefined();
    const shared = (await api.updateCharacter(made.slug, { visibility: "public", picture_ids: [sample?.id ?? ""] })).data;
    expect(shared?.image).toBe(sample?.image);
    expect((await api.getMediaUrl(photo)).data).toBeNull();
    expect((await api.deleteCharacter(made.slug)).data).toBe(true);
  });
});
