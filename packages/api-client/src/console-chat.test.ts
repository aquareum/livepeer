import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApiClient, memoryConversations, type AgentMessage, type ApiClient, type Desk, type DeskChange } from "./index";

const input = (text: string) => ({ text, app: null, aspect: "16:9" as const, duration_seconds: 5 });
const run = vi.fn(async () => ({ title: "Read 4 jobs", detail: "Today", text: "3 failed.", said: "3 of 4 jobs failed today.", rows: [{ label: "Sam", note: null, value: "9:00 AM" }], jobs: ["job_1"] }));
const change = vi.fn(async (): Promise<DeskChange> => ({ change: { change: "switch_model_off", target: "upscale", amount: null, asks: "switch off Upscale", did: "switched off Upscale", effect: "Nobody can use it.", state: "waiting" } }));
const desk: Desk = { lookups: [{ name: "jobs", about: "what ran", doing: "Looking at the jobs", asked: /jobs/i, run }], change, page: null, places: [], key: async () => "never-asked-for" };

describe("the console's chat on sample data", () => {
  let store: ReturnType<typeof memoryConversations>;
  let console_: ApiClient;
  let studio: ApiClient;
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    run.mockClear();
    change.mockClear();
    store = memoryConversations();
    console_ = createApiClient({ env: { MOCK_ONLY: "1" }, conversations: store, desk });
    studio = createApiClient({ env: { MOCK_ONLY: "1" }, conversations: store });
  });
  afterEach(() => vi.useRealTimers());

  const answer = async (id: string): Promise<AgentMessage> => {
    for (let at = 0; at < 40; at += 1) {
      await vi.advanceTimersByTimeAsync(3_000);
      const last = (await console_.getConversation(id)).data?.messages.at(-1);
      if (last?.role === "agent" && last.state !== "working") return last;
    }
    throw new Error("no answer");
  };
  const listed = async (client: ApiClient) => (await client.listConversations()).data.map(({ id }) => id);

  it("looks something up, answers with what it found, and keeps the chat out of Studio", async () => {
    const { id } = (await console_.createConversation(input("Why did jobs fail?"))).data;
    const reply = await answer(id);
    expect(run).toHaveBeenCalledTimes(1);
    expect(reply).toMatchObject({ text: "3 of 4 jobs failed today.", found: { rows: [{ label: "Sam" }], jobs: ["job_1"] }, generation_ids: [] });
    expect(await listed(console_)).toContain(id);
    expect(await listed(studio)).not.toContain(id);
    expect((await studio.getConversation(id)).data).toBeNull();
  });

  it("prices a video and makes nothing until the person says yes, then shows it in Studio too", async () => {
    const { id } = (await console_.createConversation(input("Make a video of a sailboat at golden hour"))).data;
    const priced = await answer(id);
    expect(priced).toMatchObject({ offer: { kind: "video", prompt: "A sailboat at golden hour" }, generation_ids: [] });
    expect(priced.offer?.price).toBeTruthy();
    expect(await listed(studio)).not.toContain(id);

    await console_.sendMessage(id, input("Yes, make it."));
    expect((await answer(id)).generation_ids).toHaveLength(1);
    expect(await listed(studio)).toContain(id);
  });

  it("says what it can change when asked for something else", async () => {
    const { id } = (await console_.createConversation(input("Send 0.1 ETH to my wallet"))).data;
    expect((await answer(id)).text).toMatch(/can’t change that from here/);
    expect(run).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  });

  it("offers a change, keeps the chat out of Studio, and lets it be answered once", async () => {
    const { id } = (await console_.createConversation(input("Please switch off the upscaler"))).data;
    const offered = await answer(id);
    expect(change).toHaveBeenCalledWith("switch_model_off", "switch off the upscaler", "");
    expect(offered.change).toMatchObject({ target: "upscale", state: "waiting" });
    expect(await listed(studio)).not.toContain(id);
    expect((await studio.settleChange(id, offered.id, "made")).data).toBeNull();
    const both = await Promise.all([console_.settleChange(id, offered.id, "made"), console_.settleChange(id, offered.id, "made")]);
    expect(both.filter(({ data }) => data !== null)).toHaveLength(1);
    expect((await console_.settleChange(id, offered.id, "declined")).data).toBeNull();
    // One that didn't go through can be tried again.
    expect((await console_.settleChange(id, offered.id, "waiting")).data).toMatchObject({ state: "waiting" });
  });

  it("no longer takes an answer once something else was said, or a day has gone by", async () => {
    const { id } = (await console_.createConversation(input("Switch off the upscaler"))).data;
    const first = await answer(id);
    await console_.sendMessage(id, input("Switch off the upscaler"));
    const second = await answer(id);
    expect((await console_.settleChange(id, first.id, "made")).data).toBeNull();
    vi.setSystemTime(Date.now() + 25 * 60 * 60_000);
    expect((await console_.settleChange(id, second.id, "made")).data).toBeNull();
  });
});

describe("a lookup no model may see", () => {
  it("answers in its own words with no model asked, even when the engine is down", async () => {
    const asked = vi.fn(async () => Promise.reject(new Error("the engine is down")));
    vi.stubGlobal("fetch", asked);
    const key = vi.fn(async () => "lpk_never");
    const read = vi.fn(async () => ({ title: "Read what the server wrote", detail: "The last 24 hours", text: "", said: "The engine couldn’t start.", rows: [{ label: "It", note: null, value: "", lines: [{ at: "2026-12-29T12:00:00Z", text: "SECRET LINE" }] }] }));
    const logs = { name: "logs", about: "the log", doing: "Reading", asked: /log/i, run: read, unseen: true };
    const client = createApiClient({ engine: { url: "https://engine.example" }, builderKey: "lpk_test_builder", env: {}, conversations: memoryConversations(), desk: { ...desk, key, lookups: [...desk.lookups, logs] } });
    const { id } = (await client.createConversation(input("What does the log say?"))).data;
    const last = await vi.waitFor(async () => {
      const message = (await client.getConversation(id)).data?.messages.at(-1);
      if (message?.role !== "agent" || message.state === "working") throw new Error("not yet");
      return message;
    });
    expect(last).toMatchObject({ text: "The engine couldn’t start.", found: { rows: [{ lines: [{ text: "SECRET LINE" }] }] } });
    expect(key).not.toHaveBeenCalled();
    expect(asked).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("the console's chat on a language model", () => {
  const live = { engine: { url: "https://engine.example" }, builderKey: "lpk_test_builder", env: {}, desk };
  const FACTS = "Three of four failed: they ran out of time.";

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    run.mockClear();
    change.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Asks, with a model that says `answers` in turn, and returns what the person sees and how often it was asked. */
  async function told(question: string, ...answers: string[]) {
    let asked = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: URL | string) => {
      const path = new URL(String(url)).pathname;
      if (path === "/v1/offerings") return Response.json([{ app: "chat", modes: ["single-shot"], rate_low: null, rate_high: null, rate_status: "available", stale: false, runner_count: 1, ready_count: 1, observed_at: "2026-11-28T00:00:00Z" }]);
      if (path !== "/v1/jobs") return new Response(null, { status: 404 });
      return Response.json({ choices: [{ message: { role: "assistant", content: answers[asked++] ?? "" } }] });
    }));
    const client = createApiClient(live);
    const { id } = (await client.createConversation(input(question))).data;
    for (let at = 0; at < 60; at += 1) {
      await vi.advanceTimersByTimeAsync(1_000);
      const last = (await client.getConversation(id)).data?.messages.at(-1);
      if (last?.role === "agent" && last.state !== "working") return { text: last.text, asked };
    }
    throw new Error("no answer");
  }

  it("looks when the model asks back about something it could look up", async () => {
    expect(await told("Why did jobs fail this week?", "ask\nWhich person or model should I check?", `reply\n${FACTS}`)).toEqual({ text: FACTS, asked: 2 });
    expect(run).toHaveBeenCalledWith("Why did jobs fail this week?");
  });

  it("looks when the model writes only the lookup's name, and never shows it", async () => {
    expect(await told("Why did jobs fail this week?", "jobs\nfailed week all", `reply\n${FACTS}`)).toEqual({ text: FACTS, asked: 2 });
    expect(run).toHaveBeenCalledWith("failed week all");
  });

  it("says the lookup's own words when the model has the facts and asks, or asks for the same again", async () => {
    expect(await told("Why did jobs fail?", "look\njobs failed", "ask\nWhich person?")).toEqual({ text: "3 of 4 jobs failed today.", asked: 2 });
    expect(await told("Why did jobs fail?", "look\njobs failed", "jobs\nfailed")).toEqual({ text: "3 of 4 jobs failed today.", asked: 2 });
  });
});
