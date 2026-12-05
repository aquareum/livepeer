import type { Character } from "@livepeer/api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyDatabase, testDatabase, useTestDatabase } from "../data/testing";
import { moderation, type CharacterOwners } from "./moderation";
import { postgresModerationStore } from "./postgres";

useTestDatabase();
beforeEach(emptyDatabase);

const character = (slug: string, author: string, extra: Partial<Character> = {}): Character => ({
  slug, name: slug, tagline: "", description: "", greeting: "", look: "", author, visibility: "public", mature: false, calls: false, tags: [], rating: 0, chats: 0, mine: false, image: null, pictures: [], artwork: { hues: [0, 0, 0], seed: 0 }, ...extra,
});

const fresh = (owners: CharacterOwners | null = null) => moderation(postgresModerationStore(testDatabase()), owners, () => new Date("2026-11-20T12:00:00Z"));

describe("moderation", () => {
  it("files a report without saying who sent it, and a second one from the same person updates it", async () => {
    const desk = fresh();
    const mara = character("mara", "studio-north");
    const first = await desk.report("u1", mara, "spam", null);
    expect(first).not.toHaveProperty("reporter");
    const second = await desk.report("u1", mara, "hateful", "Slurs in the greeting");
    expect(second.id).toBe(first.id);
    expect(await desk.reports()).toEqual([expect.objectContaining({ reason: "hateful", note: "Slurs in the greeting", state: "open" })]);
    await desk.report("u2", mara, "spam", null);
    expect(await desk.reports()).toHaveLength(2);
  });

  it("hides a blocked character and everything by its author, for that person only", async () => {
    const desk = fresh();
    await desk.block("u1", character("vesper", "after-hours"));
    const forU1 = await desk.visible("u1");
    expect(forU1(character("vesper", "after-hours"))).toBe(false);
    expect(forU1(character("nocturne", "after-hours"))).toBe(false);
    expect(forU1(character("mara", "studio-north"))).toBe(true);
    expect((await desk.visible("u2"))(character("vesper", "after-hours"))).toBe(true);
    expect((await desk.visible(null))(character("vesper", "after-hours"))).toBe(true);
  });

  it("never hides a person's own character from them by a block", async () => {
    const desk = fresh();
    await desk.block("u1", character("vesper", "me"));
    expect((await desk.visible("u1"))(character("mine", "me", { mine: true }))).toBe(true);
  });

  it("takes a character down for everyone when the operator hides it, closing its other reports", async () => {
    const desk = fresh();
    const lumen = character("lumen", "open-lens");
    const report = await desk.report("u1", lumen, "impersonation", null);
    await desk.report("u2", lumen, "spam", null);
    await desk.resolve(report.id, "hidden");
    expect((await desk.visible(null))(lumen)).toBe(false);
    expect((await desk.visible("u3"))(lumen)).toBe(false);
    expect((await desk.reports()).every((entry) => entry.state === "hidden")).toBe(true);
  });

  it("keeps a dismissed character up, and lists open reports first", async () => {
    const desk = fresh();
    const dismissed = await desk.report("u1", character("okon", "cutting-room"), "spam", null);
    await desk.report("u1", character("juno", "relay-club"), "violent", null);
    await desk.resolve(dismissed.id, "dismissed");
    expect((await desk.visible(null))(character("okon", "cutting-room"))).toBe(true);
    expect((await desk.reports()).map((entry) => entry.state)).toEqual(["open", "dismissed"]);
    expect(await desk.resolve("rep_missing", "hidden")).toBeNull();
  });

  describe("kept characters, which show no author", () => {
    /** Who made which character, as the instance's character store answers. */
    const made: Record<string, string> = { "wren-aaaaaa": "usr_rae", "ash-bbbbbb": "usr_rae", "pike-cccccc": "usr_kit" };
    const owners: CharacterOwners = {
      ownerOf: async (slug) => made[slug] ?? null,
      slugsOwnedBy: async (ids) => Object.keys(made).filter((slug) => ids.includes(made[slug] ?? "")),
    };
    const [wren, ash, pike] = Object.keys(made).map((slug) => character(slug, ""));
    if (!wren || !ash || !pike) throw new Error("three characters");

    it("blocks everything else by the same maker, by their id, and nothing by anyone else", async () => {
      const desk = fresh(owners);
      await desk.block("u1", wren);
      const visible = await desk.visible("u1");
      expect([wren, ash, pike].map(visible)).toEqual([false, false, true]);
      // An empty author is nobody's name: a sample character with a handle is untouched.
      expect(visible(character("mara", "studio-north"))).toBe(true);
      expect((await desk.visible("u2"))(ash)).toBe(true);
    });

    it("names the maker to the operator from sign-in when the queue is read, and to nobody else", async () => {
      const desk = fresh(owners);
      await desk.report("u1", wren, "impersonation", null);
      await desk.report("u1", character("mara", "studio-north"), "spam", null);
      expect((await desk.reports()).map((entry) => entry.author).sort()).toEqual(["", "studio-north"]);
      const asked: string[][] = [];
      const queue = await desk.reportsWithMakers(async (ids) => (asked.push(ids), new Map([["usr_rae", "Rae Okafor"]])));
      expect(queue.map((entry) => entry.author).sort()).toEqual(["Rae Okafor", "studio-north"]);
      expect(asked).toEqual([["usr_rae"]]);
      expect(JSON.stringify(queue)).not.toContain("usr_rae");
    });

    it("forgets a maker who deleted their account: blocks of them go and their reports keep no id", async () => {
      const desk = fresh(owners);
      await desk.block("u1", wren);
      await desk.report("u2", wren, "spam", null);
      await desk.forget("usr_rae");
      expect((await desk.visible("u1"))(ash)).toBe(true);
      expect((await desk.reportsWithMakers(async () => new Map([["usr_rae", "Rae Okafor"]]))).map((entry) => entry.author)).toEqual([""]);
    });

    it("lists what was taken down, for refusing a cast", async () => {
      const desk = fresh(owners);
      const report = await desk.report("u1", pike, "hateful", null);
      await desk.resolve(report.id, "hidden");
      expect(await desk.takenDown()).toEqual(["pike-cccccc"]);
    });
  });
});
