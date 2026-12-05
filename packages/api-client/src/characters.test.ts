import { describe, expect, it } from "vitest";

import { CHARACTER_LIMITS, CharacterRefused, MAX_CHARACTERS, castPrompt, createCharacters, lookOf, memoryCharacterStore } from "./characters";
import type { CharacterInput } from "./types";

const ADAM = "usr_adam";
const RAE = "usr_rae";
const wren = (extra: Partial<CharacterInput> = {}): CharacterInput => ({ name: "Wren", tagline: "A night courier.", description: "Rides the last tram and knows every shortcut.", greeting: "Where to?", look: "A wiry woman in a yellow rain cape.", visibility: "private", mature: false, ...extra });

function open() {
  let clock = Date.parse("2026-12-05T09:00:00Z");
  const characters = createCharacters({ store: memoryCharacterStore(), now: () => (clock += 1000) });
  return characters;
}

describe("characters an instance keeps", () => {
  it("makes a private character its owner finds again, and nobody else does", async () => {
    const characters = open();
    const made = await characters.create(ADAM, wren());
    expect(made).toMatchObject({ name: "Wren", look: "A wiry woman in a yellow rain cape.", visibility: "private", mine: true, author: "", calls: false, rating: 0, chats: 0, image: null });
    expect(made.slug).toMatch(/^wren-[a-z2-9]{6}$/);
    expect(await characters.get(ADAM, made.slug)).toEqual(made);
    expect(await characters.list(ADAM)).toEqual([made]);
    expect(await characters.get(RAE, made.slug)).toBeNull();
    expect(await characters.get(null, made.slug)).toBeNull();
    expect(await characters.list(RAE)).toEqual([]);
  });

  it("never shows who made a character: no name, and no id", async () => {
    const characters = open();
    const made = await characters.create(ADAM, wren({ visibility: "public" }));
    expect(JSON.stringify(await characters.get(RAE, made.slug))).not.toContain(ADAM);
    expect(await characters.ownerOf(made.slug)).toBe(ADAM);
  });

  it("gives two characters of one name different slugs that say nothing about each other", async () => {
    const characters = open();
    const [a, b] = [await characters.create(ADAM, wren()), await characters.create(RAE, wren())];
    expect(a.slug).not.toBe(b.slug);
    expect((await characters.create(ADAM, wren({ name: "愛" }))).slug).toMatch(/^character-[a-z2-9]{6}$/);
  });

  it("lists a person's own first, newest first, then what others shared", async () => {
    const characters = open();
    const mine = await characters.create(ADAM, wren());
    const newer = await characters.create(ADAM, wren({ name: "Ash", visibility: "public" }));
    const theirs = await characters.create(RAE, wren({ name: "Pike", visibility: "public" }));
    await characters.create(RAE, wren({ name: "Hidden" }));
    expect((await characters.list(ADAM)).map((entry) => entry.slug)).toEqual([newer.slug, mine.slug, theirs.slug]);
    expect((await characters.list(ADAM, { scope: "mine" })).map((entry) => entry.slug)).toEqual([newer.slug, mine.slug]);
    // What is shared, the person's own shared ones included, as a guest sees it too.
    expect((await characters.list(ADAM, { scope: "public" })).map((entry) => [entry.slug, entry.mine])).toEqual([[theirs.slug, false], [newer.slug, true]]);
    expect((await characters.list(null)).map((entry) => entry.slug)).toEqual([theirs.slug, newer.slug]);
    expect((await characters.list(ADAM, { query: "pike" })).map((entry) => entry.slug)).toEqual([theirs.slug]);
  });

  it("leaves out characters for adults only unless asked for", async () => {
    const characters = open();
    const adult = await characters.create(ADAM, wren({ mature: true }));
    expect(await characters.list(ADAM)).toEqual([]);
    expect((await characters.list(ADAM, { includeMature: true })).map((entry) => entry.slug)).toEqual([adult.slug]);
  });

  it("renames and changes a character without changing its slug, for its owner only", async () => {
    const characters = open();
    const made = await characters.create(ADAM, wren());
    const changed = await characters.update(ADAM, made.slug, { name: " Wren the Courier ", visibility: "public" });
    expect(changed).toMatchObject({ slug: made.slug, name: "Wren the Courier", visibility: "public", look: made.look });
    expect(await characters.update(RAE, made.slug, { name: "Mine now" })).toBeNull();
    expect((await characters.get(RAE, made.slug))?.name).toBe("Wren the Courier");
    // Made private again, it is gone from everyone else at once.
    await characters.update(ADAM, made.slug, { visibility: "private" });
    expect(await characters.get(RAE, made.slug)).toBeNull();
  });

  it("refuses words that are missing or too long, on the way in and on a change", async () => {
    const characters = open();
    await expect(characters.create(ADAM, wren({ name: "  " }))).rejects.toMatchObject({ code: "invalid" });
    await expect(characters.create(ADAM, wren({ look: "x".repeat(CHARACTER_LIMITS.look + 1) }))).rejects.toBeInstanceOf(CharacterRefused);
    const made = await characters.create(ADAM, wren({ look: "  " }));
    expect(made.look).toBe("");
    await expect(characters.update(ADAM, made.slug, { greeting: "" })).rejects.toMatchObject({ code: "invalid" });
    await expect(characters.update(ADAM, made.slug, { name: "x".repeat(CHARACTER_LIMITS.name + 1) })).rejects.toMatchObject({ code: "invalid" });
    expect((await characters.update(ADAM, made.slug, { tagline: "" }))?.tagline).toBe("");
  });

  it("stops at the most one person may have, and lets another be made once one is deleted", async () => {
    const characters = open();
    const made = [];
    for (let n = 0; n < MAX_CHARACTERS; n += 1) made.push(await characters.create(ADAM, wren({ name: `Wren ${n}` })));
    await expect(characters.create(ADAM, wren())).rejects.toMatchObject({ code: "too_many" });
    expect((await characters.create(RAE, wren())).mine).toBe(true);
    expect(await characters.remove(RAE, made[0]?.slug ?? "")).toBe(false);
    expect(await characters.remove(ADAM, made[0]?.slug ?? "")).toBe(true);
    expect(await characters.get(ADAM, made[0]?.slug ?? "")).toBeNull();
    expect((await characters.create(ADAM, wren())).name).toBe("Wren");
  });

  it("hides what a suspended person shared from everyone else, and shows it again when they are resumed", async () => {
    const characters = open();
    const shared = await characters.create(ADAM, wren({ visibility: "public" }));
    expect(await characters.hold(ADAM)).toBe(1);
    expect(await characters.get(RAE, shared.slug)).toBeNull();
    expect(await characters.list(null)).toEqual([]);
    expect((await characters.get(ADAM, shared.slug))?.slug).toBe(shared.slug);
    // One made while suspended waits with the rest.
    const later = await characters.create(ADAM, wren({ name: "Ash", visibility: "public" }), { held: true });
    expect(await characters.get(RAE, later.slug)).toBeNull();
    expect(await characters.release(ADAM)).toBe(2);
    expect((await characters.list(RAE)).map((entry) => entry.slug)).toEqual([later.slug, shared.slug]);
  });

  it("deletes every character of an account that is deleted, and nobody else's", async () => {
    const characters = open();
    const mine = await characters.create(ADAM, wren({ visibility: "public" }));
    await characters.create(ADAM, wren({ name: "Ash" }));
    const theirs = await characters.create(RAE, wren({ visibility: "public" }));
    expect((await characters.slugsOwnedBy([ADAM])).length).toBe(2);
    expect(await characters.forget(ADAM)).toBe(2);
    expect(await characters.get(RAE, mine.slug)).toBeNull();
    expect(await characters.ownerOf(mine.slug)).toBeNull();
    expect((await characters.list(null)).map((entry) => entry.slug)).toEqual([theirs.slug]);
    expect(await characters.slugsOwnedBy([])).toEqual([]);
  });
});

describe("a character in a prompt", () => {
  it("puts how they look in front of the scene", () => {
    expect(castPrompt({ name: "Wren", look: "A wiry woman in a yellow rain cape.", description: "Rides the last tram." }, " Crossing a wet square at night ")).toBe("Wren: A wiry woman in a yellow rain cape.\n\nCrossing a wet square at night");
  });

  it("falls back to who they are when no look was written, cut to a look's length", () => {
    expect(lookOf({ look: "  ", description: "Rides the last tram." })).toBe("Rides the last tram.");
    expect(lookOf({ look: "", description: "x".repeat(900) })).toHaveLength(CHARACTER_LIMITS.look);
    expect(castPrompt({ name: "Wren", look: "", description: "" }, "A wet square")).toBe("A wet square");
  });
});
