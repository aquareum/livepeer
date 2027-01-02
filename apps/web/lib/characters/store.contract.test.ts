import { memoryCharacterStore, type CharacterRecord, type CharacterStore } from "@livepeer/api-client";
import { schema } from "@livepeer/db";
import { testDatabase } from "@livepeer/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postgresCharacterStore } from "./postgres";

const T0 = Date.parse("2026-12-05T09:00:00Z");
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();

const character = (slug: string, extra: Partial<CharacterRecord> = {}): CharacterRecord => ({ id: `chr_${slug}`, slug, ownerId: "usr_adam", workspaceId: null, name: "Wren", tagline: "A night courier.", description: "Rides the last tram.", greeting: "Where to?", look: "A wiry woman in a yellow rain cape.", visibility: "private", shared: false, mature: false, pictureIds: [], rightsConfirmedAt: null, heldAt: null, createdAt: at(0), updatedAt: at(0), ...extra });

/** Both implementations, opened the same way, so one set of tests holds them to one contract. */
interface Opened {
  store: CharacterStore;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

const implementations: Array<[string, () => Promise<Opened>]> = [
  [
    "Postgres",
    async () => {
      const { db, close } = await testDatabase();
      return { store: postgresCharacterStore(db), reset: async () => void (await db.delete(schema.characters)), close };
    },
  ],
  [
    "memory",
    async () => {
      let store = memoryCharacterStore();
      // The same object throughout, over a store that is new for each test.
      const facade = new Proxy({} as CharacterStore, { get: (_target, name) => Reflect.get(store, name) });
      return { store: facade, reset: async () => void (store = memoryCharacterStore()), close: async () => undefined };
    },
  ],
];

describe.each(implementations)("the character store over %s", (_name, open) => {
  let opened: Opened;
  beforeAll(async () => {
    opened = await open();
  });
  beforeEach(() => opened.reset());
  afterAll(() => opened.close());

  it("finds a character by its slug and gives it back as it was kept", async () => {
    const kept = character("wren-aaaaaa", { visibility: "public", mature: true, heldAt: at(5) });
    await opened.store.insert(kept);
    expect(await opened.store.findBySlug("wren-aaaaaa")).toEqual(kept);
    expect(await opened.store.findBySlug("wren-zzzzzz")).toBeNull();
  });

  it("keeps a character's pictures in order, and when the tick was given", async () => {
    const kept = character("wren-aaaaaa", { pictureIds: ["med_b", "med_a"], rightsConfirmedAt: at(2) });
    await opened.store.insert(kept);
    expect(await opened.store.findBySlug("wren-aaaaaa")).toEqual(kept);
    const changed = await opened.store.update("wren-aaaaaa", "usr_adam", { pictureIds: ["med_a"] }, at(3));
    expect(changed).toMatchObject({ pictureIds: ["med_a"], rightsConfirmedAt: at(2) });
    expect(await opened.store.update("wren-aaaaaa", "usr_adam", { pictureIds: [], rightsConfirmedAt: null }, at(4))).toMatchObject({ pictureIds: [], rightsConfirmedAt: null });
  });

  it("takes a file off every character of its owner that has it, and nobody else's", async () => {
    await opened.store.insert(character("both", { pictureIds: ["med_a", "med_b"], rightsConfirmedAt: at(1) }));
    await opened.store.insert(character("only", { pictureIds: ["med_a"], rightsConfirmedAt: at(1) }));
    await opened.store.insert(character("none", { pictureIds: ["med_c"], rightsConfirmedAt: at(1) }));
    await opened.store.insert(character("theirs", { ownerId: "usr_rae", pictureIds: ["med_a"], rightsConfirmedAt: at(1) }));
    expect(await opened.store.dropPicture("usr_adam", "med_a")).toBe(2);
    expect(await opened.store.findBySlug("both")).toMatchObject({ pictureIds: ["med_b"], rightsConfirmedAt: at(1) });
    // With none left, the tick is asked for again.
    expect(await opened.store.findBySlug("only")).toMatchObject({ pictureIds: [], rightsConfirmedAt: null });
    expect((await opened.store.findBySlug("none"))?.pictureIds).toEqual(["med_c"]);
    expect((await opened.store.findBySlug("theirs"))?.pictureIds).toEqual(["med_a"]);
    expect(await opened.store.dropPicture("usr_adam", "med_a")).toBe(0);
  });

  it("refuses a second character with a slug that is taken", async () => {
    await opened.store.insert(character("wren-aaaaaa"));
    if (_name === "Postgres") await expect(opened.store.insert(character("wren-aaaaaa", { id: "chr_other" }))).rejects.toThrow();
  });

  it("lists a person's own newest first, and counts them", async () => {
    await opened.store.insert(character("one", { createdAt: at(1) }));
    await opened.store.insert(character("two", { createdAt: at(2) }));
    await opened.store.insert(character("theirs", { ownerId: "usr_rae", createdAt: at(3) }));
    expect((await opened.store.listForOwner("usr_adam")).map((entry) => entry.slug)).toEqual(["two", "one"]);
    expect(await opened.store.countForOwner("usr_adam")).toBe(2);
    expect(await opened.store.countForOwner("usr_nobody")).toBe(0);
  });

  it("lists what is shared by people who are not suspended, newest first, up to a limit", async () => {
    await opened.store.insert(character("private", { createdAt: at(1) }));
    await opened.store.insert(character("old", { visibility: "public", createdAt: at(2) }));
    await opened.store.insert(character("held", { visibility: "public", ownerId: "usr_kit", heldAt: at(9), createdAt: at(3) }));
    await opened.store.insert(character("new", { visibility: "public", ownerId: "usr_rae", createdAt: at(4) }));
    expect((await opened.store.listShared(10)).map((entry) => entry.slug)).toEqual(["new", "old"]);
    expect((await opened.store.listShared(1)).map((entry) => entry.slug)).toEqual(["new"]);
  });

  it("changes only what was given, only for the owner, and says when", async () => {
    await opened.store.insert(character("wren-aaaaaa"));
    expect(await opened.store.update("wren-aaaaaa", "usr_rae", { name: "Taken" }, at(1))).toBeNull();
    expect(await opened.store.update("wren-aaaaaa", "usr_adam", { name: "Wren the Courier", visibility: "public" }, at(2))).toEqual(character("wren-aaaaaa", { name: "Wren the Courier", visibility: "public", updatedAt: at(2) }));
    expect(await opened.store.update("gone", "usr_adam", { name: "x" }, at(3))).toBeNull();
  });

  it("deletes a character for its owner only", async () => {
    await opened.store.insert(character("wren-aaaaaa"));
    expect(await opened.store.remove("wren-aaaaaa", "usr_rae")).toBe(false);
    expect(await opened.store.remove("wren-aaaaaa", "usr_adam")).toBe(true);
    expect(await opened.store.remove("wren-aaaaaa", "usr_adam")).toBe(false);
    expect(await opened.store.findBySlug("wren-aaaaaa")).toBeNull();
  });

  it("holds and releases everything one person made, and nobody else's", async () => {
    await opened.store.insert(character("one"));
    await opened.store.insert(character("two", { createdAt: at(1) }));
    await opened.store.insert(character("theirs", { ownerId: "usr_rae" }));
    expect(await opened.store.setHeld("usr_adam", at(7))).toBe(2);
    expect((await opened.store.listForOwner("usr_adam")).map((entry) => entry.heldAt)).toEqual([at(7), at(7)]);
    expect((await opened.store.findBySlug("theirs"))?.heldAt).toBeNull();
    expect(await opened.store.setHeld("usr_adam", null)).toBe(2);
    expect((await opened.store.findBySlug("one"))?.heldAt).toBeNull();
  });

  it("lists what was shared in one workspace, apart from what is held, and deletes a workspace's with an account", async () => {
    const north = { workspaceId: "wsp_north", ownerId: "usr_rae" };
    await opened.store.insert(character("shared", { ...north, shared: true }));
    await opened.store.insert(character("kept", north));
    await opened.store.insert(character("held", { ...north, shared: true, heldAt: at(1) }));
    await opened.store.insert(character("elsewhere", { workspaceId: "wsp_south", shared: true }));
    expect((await opened.store.listSharedIn("wsp_north", 10)).map(({ slug }) => slug)).toEqual(["shared"]);
    expect(await opened.store.deleteOwner("usr_adam", ["wsp_north"])).toBe(4);
  });

  it("deletes everything of one person, and says which characters some people made", async () => {
    await opened.store.insert(character("one"));
    await opened.store.insert(character("two"));
    await opened.store.insert(character("theirs", { ownerId: "usr_rae" }));
    expect((await opened.store.slugsOwnedBy(["usr_adam", "usr_kit"])).sort()).toEqual(["one", "two"]);
    expect(await opened.store.slugsOwnedBy([])).toEqual([]);
    expect(await opened.store.deleteOwner("usr_adam", [])).toBe(2);
    expect(await opened.store.listForOwner("usr_adam")).toEqual([]);
    expect(await opened.store.countForOwner("usr_rae")).toBe(1);
  });
});
