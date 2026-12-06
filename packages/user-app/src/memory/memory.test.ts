import "fake-indexeddb/auto";

import { createApiClient } from "@livepeer/api-client";
import { keywordsOf } from "@livepeer/api-client/memory";
import type { Conversation, Message } from "@livepeer/api-client/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryFileRefused, exportMemories, exportName, importMemories, readMemoryFile } from "./carry-memories";
import { browserMemories } from "./device-memories";
import { firstRemembered, recall, rememberFrom, repliesIn, windowOf, type MemoryCalls } from "./device-memory";
import { findMemories, keywordScores } from "./find-memories";
import { keepMemories, saysTheSame } from "./keep-memories";
import type { KeptMemory } from "./kept-memory";
import { WRITTEN_IMPORTANCE, forgetMemory, memoryText, rewriteMemory, writeMemory } from "./write-memory";

const client = createApiClient({ env: { MOCK_ONLY: "1" } });
const calls: MemoryCalls = {
  embedTexts: async (texts) => (await client.embedTexts(texts)).data,
  extractMemories: async (input) => (await client.extractMemories(input)).data,
};
/** An instance with nobody serving vectors, as the network was on 6 December 2026. */
const withoutVectors: MemoryCalls = { ...calls, embedTexts: async () => ({ model: null, dimensions: 0, vectors: [] }) };

let made = 0;
async function memory(text: string, extra: Partial<KeptMemory> = {}, vectors = true): Promise<KeptMemory> {
  made += 1;
  const id = `m${made}`;
  const account = extra.account ?? "adam";
  const vector = vectors ? (await client.embedTexts([text])).data : null;
  return { key: `${account}:${id}`, account, id, text, tokens: keywordsOf(text), vector: vector?.vectors[0] ?? null, model: vector?.model ?? null, importance: 5, source: "conversation", conversation_id: null, character_slug: null, created_at: `2026-12-0${(made % 9) + 1}T10:00:00.000Z`, used_at: null, ...extra };
}
async function query(text: string, vectors = true) {
  const vector = vectors ? (await client.embedTexts([text])).data : null;
  return { text, vector: vector?.vectors[0] ?? null, model: vector?.model ?? null };
}

/** What one person might have said over a month, and what a message should bring back. */
const KEPT = [
  "Prefers handheld shots in natural light.",
  "Is working on a series about a lighthouse keeper called Maren.",
  "Usually goes for 9:16 because the work is for phones.",
  "Dislikes lens flare and heavy colour grading.",
  "Goes by Ada.",
  "Likes slow tracking shots over fast cuts.",
  "Is working on an advert for a ceramic mug brand called Kiln.",
  "Likes a muted palette with one warm accent.",
];
const EXPECTED: ReadonlyArray<[string, string]> = [
  ["Next shot for the lighthouse series: Maren climbs the stairs", "Is working on a series about a lighthouse keeper called Maren."],
  ["Kiln mug", "Is working on an advert for a ceramic mug brand called Kiln."],
  ["What shape should I use for a phone?", "Usually goes for 9:16 because the work is for phones."],
  ["Make it with less lens flare", "Dislikes lens flare and heavy colour grading."],
  ["A tracking shot of a fox crossing a frozen lake", "Likes slow tracking shots over fast cuts."],
  ["Which palette and colours suit a winter scene?", "Likes a muted palette with one warm accent."],
  ["Shoot the harbour handheld at dawn in natural light", "Prefers handheld shots in natural light."],
];

describe("finding a memory", () => {
  it("brings back the memory a person would expect first, with vectors and without", async () => {
    for (const vectors of [true, false]) {
      const memories = await Promise.all(KEPT.map((text) => memory(text, {}, vectors)));
      for (const [message, expected] of EXPECTED) expect(findMemories(memories, await query(message, vectors))[0]?.text, `${message} (${vectors ? "vectors" : "keywords"})`).toBe(expected);
    }
  });

  it("brings nothing back by search for a message about nothing kept", async () => {
    const memories = await Promise.all(KEPT.map((text) => memory(text)));
    expect(findMemories(memories, await query("What is the capital of Peru?"))).toEqual([]);
    expect(findMemories([], await query("lighthouse"))).toEqual([]);
  });

  it("adds a couple of the most important when there are no vectors, so a vague request still knows the person", async () => {
    const memories = [await memory("Prefers handheld shots in natural light.", { importance: 8 }, false), await memory("Is working on a series about a lighthouse.", { importance: 7 }, false), await memory("Goes by Ada.", { importance: 9 }, false), await memory("Likes a muted palette.", { importance: 5 }, false)];
    expect(findMemories(memories, await query("Another one like last time", false)).map((found) => found.text)).toEqual(["Goes by Ada.", "Prefers handheld shots in natural light."]);
    // What the search found comes first, and the limit still holds.
    expect(findMemories(memories, await query("the muted palette again", false)).map((found) => found.text)).toEqual(["Likes a muted palette.", "Goes by Ada.", "Prefers handheld shots in natural light."]);
    expect(findMemories(memories, await query("the muted palette again", false), 1)).toHaveLength(1);
  });

  it("never sends more than five, and never compares vectors from different models", async () => {
    const many = await Promise.all(Array.from({ length: 9 }, (_, index) => memory(`Likes lighthouse shot number ${index}.`)));
    expect(findMemories(many, await query("a lighthouse shot"))).toHaveLength(5);
    const other = await memory("Prefers handheld shots in natural light.", { model: "another-model" });
    const asked = await query("handheld natural light shots");
    expect(findMemories([other], { ...asked, text: "zzz" })).toEqual([]);
    expect(findMemories([{ ...other, model: asked.model }], { ...asked, text: "zzz" })).toHaveLength(1);
  });

  it("weighs a rare keyword above a common one", async () => {
    const memories = await Promise.all(["Likes shots of harbours.", "Likes shots of lighthouses.", "Likes shots of foxes."].map((text) => memory(text, {}, false)));
    const scores = keywordScores(memories, keywordsOf("lighthouse shots"));
    expect(scores.get(memories[1]!.key)).toBeGreaterThan(scores.get(memories[0]!.key)!);
  });
});

describe("keeping a memory", () => {
  it("replaces one that says nearly the same and keeps the older date, with vectors and without", async () => {
    for (const vectors of [true, false]) {
      const old = await memory("Prefers handheld shots in natural light.", { created_at: "2026-11-01T10:00:00.000Z" }, vectors);
      const other = await memory("Goes by Ada.", {}, vectors);
      const corrected = await memory("Prefers handheld shots, natural light.", {}, vectors);
      expect(saysTheSame(old, corrected)).toBe(true);
      expect(saysTheSame(other, corrected)).toBe(false);
      const change = keepMemories([old, other], [corrected]);
      expect(change.remove).toEqual([old.key]);
      expect(change.put).toEqual([{ ...corrected, created_at: "2026-11-01T10:00:00.000Z" }]);
    }
  });

  it("past the limit drops the least important, then the longest unused", async () => {
    const kept = [await memory("one harbour", { importance: 9 }), await memory("two fox", { importance: 4, used_at: "2026-12-05T00:00:00.000Z" }), await memory("three mug", { importance: 4, created_at: "2026-11-01T00:00:00.000Z" })];
    const fresh = await memory("four lighthouse", { importance: 6 });
    const change = keepMemories(kept, [fresh], 3);
    expect(change.remove).toEqual([kept[2]!.key]);
    expect(change.put).toEqual([fresh]);
    // A new one that is itself the least important is simply not kept.
    const slight = await memory("five kettle", { importance: 1 });
    expect(keepMemories(kept, [slight], 3)).toEqual({ put: [], remove: [] });
  });
});

describe("the browser's store", () => {
  beforeEach(async () => {
    await browserMemories.clear("adam");
    await browserMemories.clear("priya");
  });

  it("keeps each account's memories apart, newest first, and writes and deletes in one step", async () => {
    const first = await memory("Goes by Ada.", { created_at: "2026-12-01T10:00:00.000Z" });
    const second = await memory("Likes 9:16.", { created_at: "2026-12-03T10:00:00.000Z" });
    const theirs = await memory("Goes by Priya.", { account: "priya" });
    await browserMemories.change([first, second, theirs], []);
    expect((await browserMemories.list("adam")).map((kept) => kept.text)).toEqual(["Likes 9:16.", "Goes by Ada."]);
    expect(await browserMemories.list("priya")).toEqual([theirs]);

    await browserMemories.change([{ ...first, text: "Goes by Ada L." }], [second.key]);
    expect((await browserMemories.list("adam")).map((kept) => kept.text)).toEqual(["Goes by Ada L."]);
  });

  it("remembers how far a conversation was read, and forgets it with the account's memories", async () => {
    expect(await browserMemories.repliesRead("adam", "cnv_1")).toBe(0);
    await browserMemories.markRead("adam", "cnv_1", 3);
    await browserMemories.markRead("priya", "cnv_1", 6);
    expect(await browserMemories.repliesRead("adam", "cnv_1")).toBe(3);
    await browserMemories.change([await memory("Goes by Ada.")], []);
    await browserMemories.clear("adam");
    expect(await browserMemories.list("adam")).toEqual([]);
    expect(await browserMemories.repliesRead("adam", "cnv_1")).toBe(0);
    expect(await browserMemories.repliesRead("priya", "cnv_1")).toBe(6);
  });

  it("gives a database that exists without its tables the tables", async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase("livepeer-memory");
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("livepeer-memory");
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    await browserMemories.change([await memory("Goes by Ada.")], []);
    expect(await browserMemories.list("adam")).toHaveLength(1);
  });
});

function conversation(id: string, turns: ReadonlyArray<[string, string | null]>): Conversation {
  const messages = turns.flatMap(([asked, answered], index): Message[] => [
    { id: `u${index}`, role: "user", text: asked, cast: index === turns.length - 1 ? { slug: "maren", name: "Maren", image: null } : null, agent_model: null, created_at: "2026-12-06T10:00:00.000Z" },
    { id: `a${index}`, role: "agent", state: answered === null ? "working" : "done", steps: [], text: answered, generation_ids: [], analysis: null, elapsed_ms: 0, created_at: "2026-12-06T10:00:01.000Z" },
  ]);
  return { id, title: "A conversation", updated_at: "2026-12-06T10:00:00.000Z", messages };
}
const THREE: ReadonlyArray<[string, string]> = [
  ["I prefer handheld shots in natural light. A fox on a frozen lake.", "Here is your shot."],
  ["I'm working on a series about a lighthouse keeper.", "Tell me more."],
  ["Slower, please.", "Slowed down."],
];

describe("memory across conversations", () => {
  beforeEach(() => browserMemories.clear("adam"));
  let next = 0;
  const options = { now: () => new Date("2026-12-06T12:00:00.000Z"), id: () => `id${(next += 1)}` };

  it("reads the last five messages from each side, in the order they were said", () => {
    const long = conversation("cnv_long", Array.from({ length: 7 }, (_, index): [string, string | null] => [`ask ${index}`, index === 6 ? null : `answer ${index}`]));
    expect(repliesIn(long)).toBe(6);
    const window = windowOf(long);
    expect(window).toHaveLength(10);
    expect(window[0]).toEqual({ role: "agent", text: "answer 1" });
    expect(window.at(-1)).toEqual({ role: "user", text: "ask 6" });
  });

  it("writes memories after the third reply, keeps them on the device, and brings them back in a new conversation", async () => {
    expect(await rememberFrom(browserMemories, "adam", conversation("cnv_1", THREE.slice(0, 2)), calls, options)).toEqual([]);
    const kept = await rememberFrom(browserMemories, "adam", conversation("cnv_1", THREE), calls, options);
    expect(kept.map((memory) => [memory.text, memory.importance, memory.source, memory.conversation_id, memory.character_slug, memory.created_at])).toEqual([
      ["Is working on a series about a lighthouse keeper.", 7, "conversation", "cnv_1", "maren", "2026-12-06T12:00:00.000Z"],
      ["Likes handheld shots in natural light.", 5, "conversation", "cnv_1", "maren", "2026-12-06T12:00:00.000Z"],
    ]);
    expect(kept.every((memory) => memory.vector && memory.model === "sample-words-256")).toBe(true);
    expect(await browserMemories.list("adam")).toHaveLength(2);

    // What the message found comes first, then the standing memories: the project matters enough to go with every message.
    expect(await recall(browserMemories, "adam", "The next lighthouse shot, at dusk", calls, options)).toEqual(["Likes handheld shots in natural light.", "Is working on a series about a lighthouse keeper."]);
    expect((await browserMemories.list("adam")).find((memory) => memory.text.includes("lighthouse"))?.used_at).toBe("2026-12-06T12:00:00.000Z");
    // A message about nothing kept still carries the standing memory, and nothing else.
    expect(await recall(browserMemories, "adam", "What is the capital of Peru?", calls, options)).toEqual(["Is working on a series about a lighthouse keeper."]);
    expect(await recall(browserMemories, "priya", "The next lighthouse shot", calls, options)).toEqual([]);
  });

  it("never reads the same replies twice, and doesn't write what it already keeps", async () => {
    const extract = vi.fn(calls.extractMemories);
    const counted = { ...calls, extractMemories: extract };
    await rememberFrom(browserMemories, "adam", conversation("cnv_2", THREE), counted, options);
    await rememberFrom(browserMemories, "adam", conversation("cnv_2", THREE), counted, options);
    expect(extract).toHaveBeenCalledTimes(1);
    // The same things said in another conversation are known, and not kept again.
    expect(await rememberFrom(browserMemories, "adam", conversation("cnv_3", THREE), counted, options)).toEqual([]);
    expect(extract).toHaveBeenCalledTimes(2);
    expect(extract.mock.calls[1]?.[0].known).toEqual(expect.arrayContaining(["Likes handheld shots in natural light."]));
    expect(await browserMemories.list("adam")).toHaveLength(2);
  });

  it("keeps nothing when the instance can't write memories, and waits for the next third reply", async () => {
    const failing = { ...calls, extractMemories: vi.fn(async () => null) };
    expect(await rememberFrom(browserMemories, "adam", conversation("cnv_4", THREE), failing, options)).toEqual([]);
    expect(await rememberFrom(browserMemories, "adam", conversation("cnv_4", THREE), calls, options)).toEqual([]);
    expect(await browserMemories.list("adam")).toEqual([]);
    const six = [...THREE, ...THREE.map(([asked, answered]): [string, string] => [asked, answered])];
    expect(await rememberFrom(browserMemories, "adam", conversation("cnv_4", six), calls, options)).toHaveLength(2);
  });

  it("works on keywords alone where nobody serves vectors, and makes the vectors once somebody does", async () => {
    const kept = await rememberFrom(browserMemories, "adam", conversation("cnv_5", THREE), withoutVectors, options);
    expect(kept.map((memory) => [memory.vector, memory.model])).toEqual([[null, null], [null, null]]);
    const embed = vi.fn(withoutVectors.embedTexts);
    expect((await recall(browserMemories, "adam", "The next lighthouse shot", { embedTexts: embed }, options)).sort()).toEqual(["Is working on a series about a lighthouse keeper.", "Likes handheld shots in natural light."]);
    // With no vectors kept there is nothing to compare a message's with, so none is asked for.
    expect(embed).not.toHaveBeenCalled();

    const later: ReadonlyArray<[string, string]> = [["I don't like lens flare", "Noted."], ["A harbour at dawn", "Here it is."], ["Wider", "Done."]];
    await rememberFrom(browserMemories, "adam", conversation("cnv_6", later), calls, options);
    const all = await browserMemories.list("adam");
    expect(all).toHaveLength(3);
    expect(all.every((memory) => memory.vector && memory.model === "sample-words-256")).toBe(true);
  });

  it("sends a message with keywords alone when its vector is slow or fails", async () => {
    await rememberFrom(browserMemories, "adam", conversation("cnv_7", THREE), calls, options);
    const slow = { embedTexts: () => new Promise<null>(() => {}) };
    expect((await recall(browserMemories, "adam", "The next lighthouse shot", slow, { ...options, waitMs: 20 })).sort()).toEqual(["Is working on a series about a lighthouse keeper.", "Likes handheld shots in natural light."]);
    const broken = { embedTexts: async () => Promise.reject(new Error("offline")) };
    expect((await recall(browserMemories, "adam", "The next lighthouse shot", broken, options)).sort()).toEqual(["Is working on a series about a lighthouse keeper.", "Likes handheld shots in natural light."]);
  });
});

describe("memories a person writes and corrects themselves", () => {
  beforeEach(() => browserMemories.clear("adam"));
  let next = 0;
  const options = { now: () => new Date("2026-12-06T12:00:00.000Z"), id: () => `w${(next += 1)}` };

  it("keeps a written memory as one line, findable by its words and its meaning, and important enough to stand", async () => {
    const kept = await writeMemory(browserMemories, "adam", "  The client is a ceramics brand\ncalled Kiln.  ", calls, options);
    expect(kept).toMatchObject({ text: "The client is a ceramics brand called Kiln.", source: "written", importance: WRITTEN_IMPORTANCE, conversation_id: null, model: "sample-words-256", created_at: "2026-12-06T12:00:00.000Z" });
    expect(kept?.tokens).toEqual(expect.arrayContaining(["ceramic", "kiln"]));
    // It goes with a message that has nothing to do with it, as a standing memory.
    expect(await recall(browserMemories, "adam", "Another one like last time", calls, options)).toEqual(["The client is a ceramics brand called Kiln."]);
    expect(await writeMemory(browserMemories, "adam", "   \n ", calls, options)).toBeNull();
    expect(memoryText("x".repeat(500))).toHaveLength(200);
  });

  it("replaces a memory that says nearly the same, and keeps one without a vector where none can be made", async () => {
    await writeMemory(browserMemories, "adam", "Prefers handheld shots in natural light.", calls, options);
    await writeMemory(browserMemories, "adam", "prefers handheld shots, in natural light", calls, options);
    expect((await browserMemories.list("adam")).map((memory) => memory.text)).toEqual(["prefers handheld shots, in natural light"]);
    const plain = await writeMemory(browserMemories, "adam", "Dislikes lens flare.", withoutVectors, options);
    expect(plain).toMatchObject({ vector: null, model: null });
    const offline = await writeMemory(browserMemories, "adam", "Usually goes for 9:16.", { embedTexts: async () => Promise.reject(new Error("offline")) }, options);
    expect(offline).toMatchObject({ vector: null, model: null, text: "Usually goes for 9:16." });
  });

  it("rewrites a memory in place, makes it findable by its new words, and deletes one", async () => {
    const [first] = await rememberFrom(browserMemories, "adam", conversation("cnv_w", THREE), calls, options);
    const changed = await rewriteMemory(browserMemories, first!, "Is working on a series about a harbour pilot.", calls);
    expect(changed).toMatchObject({ key: first!.key, created_at: first!.created_at, conversation_id: "cnv_w", source: "written", text: "Is working on a series about a harbour pilot." });
    expect(changed?.vector).not.toBe(first!.vector);
    expect(changed?.tokens).toContain("harbour");
    expect((await browserMemories.list("adam")).map((memory) => memory.text)).not.toContain(first!.text);
    // Nothing changes for the same words, and empty words change nothing: deleting is its own act.
    expect(await rewriteMemory(browserMemories, changed!, changed!.text, { embedTexts: async () => Promise.reject(new Error("not asked")) })).toBe(changed);
    expect(await rewriteMemory(browserMemories, changed!, "  ", calls)).toBeNull();
    await forgetMemory(browserMemories, changed!);
    expect((await browserMemories.list("adam")).map((memory) => memory.key)).not.toContain(changed!.key);
  });

  it("says so the first time a device remembers anything, and not again", async () => {
    const kept = await rememberFrom(browserMemories, "adam", conversation("cnv_f", THREE), calls, options);
    expect(await firstRemembered(browserMemories, "adam", kept)).toBe(true);
    expect(await firstRemembered(browserMemories, "adam", [])).toBe(false);
    const later = await writeMemory(browserMemories, "adam", "Dislikes heavy colour grading.", calls, options);
    expect(await firstRemembered(browserMemories, "adam", [later!])).toBe(false);
  });

  it("notes which memories went with which reply, for each account apart, until everything is deleted", async () => {
    await browserMemories.markSent("adam", "cnv_s", "msg_2", ["Likes handheld shots."]);
    await browserMemories.markSent("adam", "cnv_s", "msg_4", ["Likes handheld shots.", "Dislikes lens flare."]);
    await browserMemories.markSent("adam", "cnv_s2", "msg_2", ["Usually goes for 9:16."]);
    await browserMemories.markSent("adam", "cnv_s", "msg_6", []);
    expect(await browserMemories.sentIn("adam", "cnv_s")).toEqual({ msg_2: ["Likes handheld shots."], msg_4: ["Likes handheld shots.", "Dislikes lens flare."] });
    expect(await browserMemories.sentIn("priya", "cnv_s")).toEqual({});
    await browserMemories.clear("adam");
    expect(await browserMemories.sentIn("adam", "cnv_s")).toEqual({});
  });
});

describe("carrying memories to another device", () => {
  beforeEach(async () => {
    await browserMemories.clear("adam");
    await browserMemories.clear("priya");
  });
  let next = 0;
  const options = { now: () => new Date("2026-12-07T09:00:00.000Z"), id: () => `c${(next += 1)}` };

  it("exports the sentences and what is known of them, with no vectors, and brings them back whole", async () => {
    await rememberFrom(browserMemories, "adam", conversation("cnv_x", THREE), calls, { now: () => new Date("2026-12-06T12:00:00.000Z") });
    await writeMemory(browserMemories, "adam", "The client is a ceramics brand called Kiln.", calls, { now: () => new Date("2026-12-06T13:00:00.000Z") });
    const file = exportMemories(await browserMemories.list("adam"), new Date("2026-12-07T08:00:00.000Z"));
    expect(file).toMatchObject({ livepeer_memories: 1, exported_at: "2026-12-07T08:00:00.000Z" });
    expect(file.memories).toHaveLength(3);
    expect(file.memories[0]).toEqual({ text: "The client is a ceramics brand called Kiln.", importance: 8, source: "written", created_at: "2026-12-06T13:00:00.000Z", conversation_id: null, character_slug: null });
    expect(JSON.stringify(file)).not.toMatch(/vector|tokens|account|used_at/);
    expect(exportName(new Date("2026-12-07T08:00:00.000Z"))).toBe("livepeer-memories-2026-12-07.json");

    // Another person's browser opens the file: the same memories, findable there, under that person alone.
    expect(await importMemories(browserMemories, "priya", JSON.stringify(file), calls, options)).toEqual({ added: 3, alreadyHere: 0 });
    const there = await browserMemories.list("priya");
    expect(there.map((memory) => [memory.text, memory.importance, memory.source, memory.created_at, memory.conversation_id])).toEqual((await browserMemories.list("adam")).map((memory) => [memory.text, memory.importance, memory.source, memory.created_at, memory.conversation_id]));
    expect(there.every((memory) => memory.account === "priya" && memory.vector && memory.model === "sample-words-256" && memory.tokens.length > 0)).toBe(true);
    // Opened a second time, nothing is added twice.
    expect(await importMemories(browserMemories, "priya", JSON.stringify(file), calls, options)).toEqual({ added: 0, alreadyHere: 3 });
    expect(await browserMemories.list("priya")).toHaveLength(3);
  });

  it("opens a file edited by hand, and passes over what has no words", () => {
    const now = new Date("2026-12-07T09:00:00.000Z");
    const read = readMemoryFile(JSON.stringify({ livepeer_memories: 1, memories: [{ text: "  Likes slow\ntracking shots. " }, { text: "x".repeat(400), importance: 42, source: "elsewhere", created_at: "not a date" }, { text: "   " }, "a string", null, { importance: 9 }, { text: "Dislikes lens flare.", importance: 6.4, source: "conversation", created_at: "2026-11-01T10:00:00Z", conversation_id: "cnv_1" }] }), now);
    expect(read).toEqual([
      { text: "Likes slow tracking shots.", importance: 5, source: "written", created_at: "2026-12-07T09:00:00.000Z", conversation_id: null, character_slug: null },
      { text: "x".repeat(200), importance: 10, source: "written", created_at: "2026-12-07T09:00:00.000Z", conversation_id: null, character_slug: null },
      { text: "Dislikes lens flare.", importance: 6, source: "conversation", created_at: "2026-11-01T10:00:00.000Z", conversation_id: "cnv_1", character_slug: null },
    ]);
  });

  it("refuses a file that isn't an export, or is from a newer version, and changes nothing", async () => {
    for (const contents of ["not json", "[]", "null", JSON.stringify({ memories: [] }), JSON.stringify({ livepeer_memories: 1, memories: "many" })]) expect(() => readMemoryFile(contents), contents).toThrow("That file isn’t a memory export.");
    expect(() => readMemoryFile(JSON.stringify({ livepeer_memories: 2, memories: [] }))).toThrow(/newer version/);
    await expect(importMemories(browserMemories, "adam", "not json", calls, options)).rejects.toBeInstanceOf(MemoryFileRefused);
    expect(await browserMemories.list("adam")).toEqual([]);
  });

  it("keeps what it can't get a vector for, and stops asking once the instance declines", async () => {
    const file = JSON.stringify({ livepeer_memories: 1, memories: Array.from({ length: 40 }, (_, index) => ({ text: `Project scene${index} needs prop${index} and lens${index}.` })) });
    // The second batch is declined, as a person over their limit for the minute is.
    const embed = vi.fn(async (texts: string[]) => (embed.mock.calls.length > 1 ? null : (await client.embedTexts(texts)).data));
    expect((await importMemories(browserMemories, "adam", file, { embedTexts: embed }, options)).added).toBe(40);
    expect(embed).toHaveBeenCalledTimes(2);
    const kept = await browserMemories.list("adam");
    expect(kept.filter((memory) => memory.vector)).toHaveLength(16);
    expect(kept.filter((memory) => !memory.vector && memory.tokens.length > 0)).toHaveLength(24);
  });
});
