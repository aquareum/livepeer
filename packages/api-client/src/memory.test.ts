import { afterEach, describe, expect, it, vi } from "vitest";

import { routingMessages, ROUTE_MAX_TOKENS } from "./agent/route";
import { NotAvailable } from "./generation/refusals";
import { createApiClient } from "./index";
import { MEMORY_LIMITS, MemoryRefused, extractionMessages, isPrivate, keywordsOf, likeness, memoriesFrom, memoryWindow, packVector, parseDrafts, textsToEmbed, unpackVector } from "./memory";
import { MOCK_EMBEDDING_MODEL, embedStoredTexts, extractStoredMemories } from "./mock/memory";
import { memoryConversations } from "./mock/conversations";

const everything = { image: true, video: true, film: true, animate: true, watch: true };
const said = (role: "user" | "agent", text: string) => ({ role, text });

describe("what a message carries of a device's memory", () => {
  it("keeps text only, each once, cut to length, and no more than the agent is shown", () => {
    const long = "Prefers handheld shots. ".repeat(20);
    const kept = memoriesFrom(["  Likes 9:16.  ", "likes 9:16.", 7, null, "", long, "a", "b", "c", "d"]);
    expect(kept).toHaveLength(MEMORY_LIMITS.sent);
    expect(kept[0]).toBe("Likes 9:16.");
    expect(kept[1]).toHaveLength(MEMORY_LIMITS.text);
    expect(kept[1]?.endsWith("…")).toBe(true);
    expect(memoriesFrom("Likes 9:16")).toEqual([]);
    expect(memoriesFrom(undefined)).toEqual([]);
  });

  it("puts them in the agent's instructions once, under their own heading, and nowhere in the conversation", () => {
    const sent = routingMessages([{ role: "user", content: "Another one like last time" }], everything, ["Prefers handheld shots in natural light.", "Is working on a series about a lighthouse."]);
    expect(sent).toHaveLength(2);
    expect(sent[0]?.role).toBe("system");
    expect(sent[0]?.content).toContain("From earlier conversations");
    expect(sent[0]?.content.match(/Prefers handheld shots in natural light\./g)).toHaveLength(1);
    expect(sent[0]?.content).toContain("- Is working on a series about a lighthouse.");
    expect(sent[1]).toEqual({ role: "user", content: "Another one like last time" });
    expect(routingMessages([{ role: "user", content: "Hello" }], everything)[0]?.content).not.toContain("From earlier conversations");
  });

  it("still fits the model's context with the most memory and the most conversation", () => {
    const history = Array.from({ length: 8 }, (_, index) => ({ role: index % 2 === 0 ? ("user" as const) : ("assistant" as const), content: "x".repeat(600) }));
    const memories = memoriesFrom(Array.from({ length: 5 }, (_, index) => `${index} ${"y".repeat(300)}`));
    const characters = routingMessages(history, everything, memories).reduce((sum, message) => sum + message.content.length, 0);
    // Four characters a token is the usual rule of thumb; three is the careful one.
    expect(characters / 3 + ROUTE_MAX_TOKENS).toBeLessThan(4096);
  });
});

describe("the end of a conversation, as memories are written from it", () => {
  it("reads the last ten messages, each cut to length, and passes over what isn't one", () => {
    const messages = [...Array.from({ length: 14 }, (_, index) => said(index % 2 === 0 ? "user" : "agent", `message ${index}`)), { role: "system", text: "ignored" }, { role: "user", text: "   " }, "nonsense"];
    const window = memoryWindow(messages);
    expect(window).toHaveLength(MEMORY_LIMITS.window);
    expect(window[0]).toEqual({ role: "user", text: "message 4" });
    expect(memoryWindow([said("user", "z".repeat(900))])[0]?.text).toHaveLength(MEMORY_LIMITS.windowChars);
  });

  it("refuses one with nothing from the person, and one that isn't a list", () => {
    expect(() => memoryWindow([said("agent", "Here is your shot.")])).toThrow(MemoryRefused);
    expect(() => memoryWindow("I like 9:16")).toThrow(MemoryRefused);
  });

  it("tells the model what is worth a note, what never is, and what is already kept", () => {
    const [system, user] = extractionMessages([said("user", "I prefer handheld"), said("agent", "Noted.")], ["Likes 9:16."]);
    expect(system?.content).toContain("health, money, religion, politics, sexuality");
    expect(system?.content).toContain("the single word none");
    expect(user?.content).toBe("Already kept:\n- Likes 9:16.\n\nThe conversation:\nPerson: I prefer handheld\nAssistant: Noted.");
    expect(extractionMessages([said("user", "Hello")], [])[1]?.content).toBe("The conversation:\nPerson: Hello");
  });
});

describe("reading the model's memories", () => {
  it("reads a score and a note from each line, however the model dresses it", () => {
    expect(parseDrafts("7 | Prefers handheld shots in natural light.\n- 9: Is working on a series about a lighthouse.\n6. “Dislikes lens flare.”")).toEqual([
      { text: "Prefers handheld shots in natural light.", importance: 7 },
      { text: "Is working on a series about a lighthouse.", importance: 9 },
      { text: "Dislikes lens flare.", importance: 6 },
    ]);
  });

  it("writes nothing for none, for talk, and for an empty answer", () => {
    expect(parseDrafts("none")).toEqual([]);
    expect(parseDrafts("Here is what I noticed about the person.")).toEqual([]);
    expect(parseDrafts("")).toEqual([]);
  });

  it("passes over a note too slight to keep, one already kept and one it must never write", () => {
    const answer = ["2 | Said hello.", "7 | Likes 9:16.", "8 | Takes medication for anxiety.", "8 | Prefers slow pans.", "7 | Prefers slow pans.", "12 | Is working on a film about a church."].join("\n");
    expect(parseDrafts(answer, ["likes 9:16."])).toEqual([
      { text: "Prefers slow pans.", importance: 8 },
      { text: "Is working on a film about a church.", importance: 10 },
    ]);
  });

  it("keeps no more than three, and cuts a long one", () => {
    const drafts = parseDrafts(["5 | one", "5 | two", "5 | three", "5 | four", `6 | ${"w".repeat(400)}`].join("\n"));
    expect(drafts.map((draft) => draft.text)).toEqual(["one", "two", "three"]);
    expect(parseDrafts(`6 | ${"w".repeat(400)}`)[0]?.text).toHaveLength(MEMORY_LIMITS.text);
  });

  it("knows what is about the person and what is about their work", () => {
    for (const text of ["Was diagnosed with diabetes.", "Is in debt.", "Votes Republican.", "Is a Catholic.", "Lives at 12 Mill Lane.", "Their password is hunter2."]) expect(isPrivate(text), text).toBe(true);
    for (const text of ["Is making a documentary about a bank robbery.", "Likes shots of churches at dawn.", "Prefers a straight-on framing.", "Is working on a political thriller."]) expect(isPrivate(text), text).toBe(false);
  });
});

describe("keywords and vectors", () => {
  it("takes a text's words without the common ones, and keeps a shape whole", () => {
    expect(keywordsOf("I always shoot in 9:16, with the Lighthouse at dusk.")).toEqual(["shoot", "9:16", "lighthouse", "dusk"]);
    // A plural finds its singular, and words that only say someone wants something are left out.
    expect(keywordsOf("Likes handheld shots of churches and glasses")).toEqual(["handheld", "shot", "church", "glass"]);
    expect(keywordsOf("Make another one, please")).toEqual([]);
    expect(keywordsOf("")).toEqual([]);
    expect(keywordsOf("Café à Zürich")).toEqual(["café", "zürich"]);
  });

  it("packs a vector to one signed byte a number and reads it back at unit length", () => {
    const packed = packVector([3, -4, 0]);
    expect(packed).toBe(btoa(String.fromCharCode(76, 154, 0)));
    expect([...unpackVector(packed)]).toEqual([76, -102, 0]);
    expect(likeness(unpackVector(packed), unpackVector(packed))).toBeCloseTo(1, 1);
    expect(likeness(unpackVector(packVector([1, 0])), unpackVector(packVector([0, 1])))).toBe(0);
    expect(likeness(unpackVector(packVector([1, 0])), unpackVector(packVector([-1, 0])))).toBeCloseTo(-1, 1);
  });

  it("never finds vectors of different lengths alike, or an empty one", () => {
    expect(likeness(unpackVector(packVector([1, 0])), unpackVector(packVector([1, 0, 0])))).toBe(0);
    expect(likeness(new Int8Array(0), new Int8Array(0))).toBe(0);
    expect(unpackVector(packVector([0, 0, 0]))).toEqual(new Int8Array(3));
  });

  it("refuses more texts than a call takes, and anything that isn't text", () => {
    expect(textsToEmbed(["a", "b"])).toEqual(["a", "b"]);
    expect(textsToEmbed(["q".repeat(900)])[0]).toHaveLength(MEMORY_LIMITS.embedChars);
    expect(() => textsToEmbed(Array.from({ length: 17 }, () => "a"))).toThrow(MemoryRefused);
    expect(() => textsToEmbed(["a", 3])).toThrow(MemoryRefused);
    expect(() => textsToEmbed("a")).toThrow(MemoryRefused);
  });
});

describe("the mock's memories and vectors", () => {
  it("writes down what the person plainly said about themselves, the weightiest first", () => {
    const window = [
      said("user", "I prefer handheld shots in natural light. Make me a fox on a frozen lake."),
      said("agent", "I love a tracking shot for that."),
      said("user", "I'm working on a series about a lighthouse keeper!"),
      said("user", "I don't like lens flare"),
      said("user", "Call me Ada."),
    ];
    expect(extractStoredMemories(window, [])).toEqual([
      { text: "Goes by Ada.", importance: 8 },
      { text: "Is working on a series about a lighthouse keeper.", importance: 7 },
      { text: "Dislikes lens flare.", importance: 6 },
    ]);
  });

  it("writes nothing from a plain request, nothing already kept and nothing it must never write", () => {
    expect(extractStoredMemories([said("user", "A fox crosses a frozen lake, slow tracking shot")], [])).toEqual([]);
    expect(extractStoredMemories([said("user", "I prefer 9:16")], ["likes 9:16."])).toEqual([]);
    expect(extractStoredMemories([said("user", "I'm working on paying off my mortgage")], [])).toEqual([]);
  });

  it("gives the same text the same vector, and texts that share words land nearer than ones that don't", () => {
    const { model, dimensions, vectors } = embedStoredTexts(["handheld shots in natural light", "natural light, handheld camera", "a recipe for lemon cake", "handheld shots in natural light"]);
    expect(model).toBe(MOCK_EMBEDDING_MODEL);
    expect(dimensions).toBe(256);
    const [first, near, far, again] = vectors.map(unpackVector);
    expect(first).toHaveLength(256);
    expect(again).toEqual(first);
    expect(likeness(first!, near!)).toBeGreaterThan(0.5);
    expect(likeness(first!, far!)).toBeLessThan(0.2);
    expect(embedStoredTexts([]).vectors).toEqual([]);
  });
});

/** An engine offering `apps`, that answers a chat job with `answer` and an embeddings job with one vector a text. */
function engine(apps: string[], answer = "none") {
  const jobs: Array<{ authorization: string | null; body: { app: string; path: string; payload: { model?: string; input?: string[]; messages?: Array<{ role: string; content: string }>; max_tokens?: number } } }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL | string, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      if (path === "/v1/offerings") return Response.json(apps.map((app) => ({ app, modes: ["single-shot"], rate_low: null, rate_high: null, rate_status: "available", stale: false, runner_count: 1, ready_count: 1, observed_at: "2026-12-06T00:00:00Z" })));
      if (path !== "/v1/jobs") return new Response(null, { status: 404 });
      const body = JSON.parse(String(init?.body)) as (typeof jobs)[number]["body"];
      jobs.push({ authorization: new Headers(init?.headers).get("authorization"), body });
      if (body.path === "/v1/embeddings") return Response.json({ model: "runner-says", data: (body.payload.input ?? []).map((_, index) => ({ index, embedding: index === 0 ? [3, -4, 0] : [0, 0, 5] })).reverse() });
      return Response.json({ choices: [{ message: { role: "assistant", content: answer } }] });
    }),
  );
  return jobs;
}

const live = { engine: { url: "https://engine.example" }, builderKey: "lpk_test_builder", env: {}, describeApps: async (apps: string[]) => apps.map((app) => ({ app, model: app.includes("embeddings") ? "bge-m3" : "qwen3.8-27b", context_tokens: 4096 })) };
const window = [said("user", "I prefer handheld shots in natural light."), said("agent", "Noted.")];

describe("memory through the API client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("writes and embeds from the words alone in mock-only mode, and asks no engine", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const client = createApiClient({ ...live, env: { MOCK_ONLY: "1" } });
    const drafts = await client.extractMemories({ messages: window });
    expect(drafts).toEqual({ data: [{ text: "Likes handheld shots in natural light.", importance: 5 }], source: "mock" });
    const vectors = await client.embedTexts(["handheld", "natural light"]);
    expect(vectors.source).toBe("mock");
    expect(vectors.data).toMatchObject({ model: MOCK_EMBEDDING_MODEL, dimensions: 256 });
    expect(vectors.data.vectors).toHaveLength(2);
    expect((await client.embedTexts([])).data).toEqual({ model: MOCK_EMBEDDING_MODEL, dimensions: 256, vectors: [] });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("asks the agent's language model for memories, as the signed-in builder", async () => {
    const jobs = engine(["chat"], "7 | Prefers handheld shots in natural light.\n8 | Likes 9:16.");
    const drafts = await createApiClient(live).extractMemories({ messages: window, known: ["Likes 9:16."] });
    expect(drafts).toEqual({ data: [{ text: "Prefers handheld shots in natural light.", importance: 7 }], source: "live" });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ authorization: "Bearer lpk_test_builder", body: { app: "chat", path: "/v1/chat/completions", payload: { model: "qwen3.8-27b", max_tokens: 300 } } });
    expect(jobs[0]?.body.payload.messages?.[1]?.content).toContain("Already kept:\n- Likes 9:16.");
  });

  it("says chat isn't available when no language model is offered, and sends no job", async () => {
    const jobs = engine(["text-to-image"]);
    await expect(createApiClient(live).extractMemories({ messages: window })).rejects.toBeInstanceOf(NotAvailable);
    expect(jobs).toHaveLength(0);
  });

  it("writes nothing and makes nothing up for someone with no key on the network", async () => {
    const jobs = engine(["chat", "embeddings"]);
    const client = createApiClient({ engine: live.engine, env: {} });
    await expect(client.extractMemories({ messages: window })).rejects.toBeInstanceOf(NotAvailable);
    expect(await client.embedTexts(["handheld"])).toEqual({ data: { model: null, dimensions: 0, vectors: [] }, source: "live" });
    expect(jobs).toHaveLength(0);
  });

  it("answers that there are no vectors to be had when nobody serves them, and spends nothing", async () => {
    const jobs = engine(["chat"]);
    expect(await createApiClient(live).embedTexts(["handheld"])).toEqual({ data: { model: null, dimensions: 0, vectors: [] }, source: "live" });
    expect(jobs).toHaveLength(0);
  });

  it("makes vectors where an operator serves them, in the order asked, packed for a device", async () => {
    const jobs = engine(["chat", "acme/embeddings/bge-m3"]);
    const client = createApiClient(live);
    // Asked for nothing, it names the model and sends no job.
    expect((await client.embedTexts([])).data).toEqual({ model: "bge-m3", dimensions: 0, vectors: [] });
    expect(jobs).toHaveLength(0);

    const made = await client.embedTexts(["first", "second"]);
    expect(made.source).toBe("live");
    expect(made.data).toEqual({ model: "bge-m3", dimensions: 3, vectors: [packVector([3, -4, 0]), packVector([0, 0, 5])] });
    expect(jobs[0]).toMatchObject({ authorization: "Bearer lpk_test_builder", body: { app: "acme/embeddings/bge-m3", path: "/v1/embeddings", payload: { model: "bge-m3", input: ["first", "second"] } } });
  });

  it("refuses an answer that isn't one vector a text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: URL | string) =>
        new URL(String(url)).pathname === "/v1/offerings"
          ? Response.json([{ app: "embeddings", modes: ["single-shot"], rate_low: null, rate_high: null, rate_status: "available", stale: false, runner_count: 1, ready_count: 1, observed_at: "2026-12-06T00:00:00Z" }])
          : Response.json({ data: [{ index: 0, embedding: [1, 2] }] }),
      ),
    );
    await expect(createApiClient(live).embedTexts(["first", "second"])).rejects.toThrow(/one vector a text/);
  });
});

describe("memories sent with a message", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const message = (text: string) => ({ text, app: null, aspect: "16:9" as const, duration_seconds: 5, memories: ["Prefers handheld shots in natural light."] });

  it("reach the model with the message and are never written into the conversation", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const jobs = engine(["chat"], "reply\nHandheld it is.");
    const store = memoryConversations();
    const client = createApiClient({ ...live, conversations: store });
    const created = (await client.createConversation(message("Another one like last time"))).data;
    await vi.waitFor(() => expect(jobs).toHaveLength(1));
    expect(jobs[0]?.body.payload.messages?.[0]?.content).toContain("- Prefers handheld shots in natural light.");

    await client.sendMessage(created.id, message("And one more"));
    await vi.waitFor(() => expect(jobs).toHaveLength(2));
    expect(jobs[1]?.body.payload.messages?.[0]?.content).toContain("- Prefers handheld shots in natural light.");

    expect(JSON.stringify(await store.get(created.id))).not.toContain("handheld");
    expect(JSON.stringify((await client.getConversation(created.id)).data)).not.toContain("handheld");
  });

  it("are taken and ignored by the mock agent, which has no model to tell", async () => {
    const store = memoryConversations();
    const client = createApiClient({ env: { MOCK_ONLY: "1" }, conversations: store });
    const created = (await client.createConversation(message("A fox crosses a frozen lake, slow tracking shot"))).data;
    expect(created.messages).toHaveLength(2);
    expect(JSON.stringify(await store.get(created.id))).not.toContain("handheld");
  });
});
