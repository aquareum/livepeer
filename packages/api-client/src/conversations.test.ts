import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryStorage } from "@livepeer/storage/memory";

import { CONVERSATION_IDLE_MS, createApiClient, createMediaStore, memoryConversations, memoryUploadRecords } from "./index";

const input = (text: string) => ({ text, app: null, aspect: "16:9" as const, duration_seconds: 5 });

describe("conversations (mock agent)", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it("starts a turn that works through steps, then replies", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation(input("Tracking shot beside a runner at night"))).data;
    const [user, agent] = created.messages;
    expect(user).toMatchObject({ role: "user", text: "Tracking shot beside a runner at night" });
    expect(agent).toMatchObject({ role: "agent", state: "working", text: null });

    vi.advanceTimersByTime(60_000);
    const done = (await client.getConversation(created.id)).data?.messages[1];
    if (done?.role !== "agent") throw new Error("expected an agent message");
    expect(done.state).toBe("done");
    expect(done.steps.every((step) => step.state === "done")).toBe(true);
    expect(done.steps.at(-1)).toMatchObject({ kind: "review", app: "video-understanding" });
    expect(done.generation_ids).toHaveLength(1);
    expect(done.text).toBeTruthy();
  });

  it("asks what to make when a request only names the kind of thing, then makes the answer", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation({ ...input("Make a video"), app: "text-to-video" })).data;
    vi.advanceTimersByTime(60_000);
    const asked = (await client.getConversation(created.id)).data?.messages[1];
    if (asked?.role !== "agent") throw new Error("expected an agent message");
    expect(asked.state).toBe("done");
    expect(asked.generation_ids).toHaveLength(0);
    expect(asked.text).toMatch(/What should it show\?/);

    // The answer has no capability of its own and none of the words that mark a shot.
    await client.sendMessage(created.id, input("A red fox crossing a frozen lake"));
    vi.advanceTimersByTime(60_000);
    const made = (await client.getConversation(created.id)).data?.messages[3];
    if (made?.role !== "agent") throw new Error("expected an agent message");
    expect(made.generation_ids).toHaveLength(1);
    expect(made.steps.find((step) => step.title === "Generate the shot")).toMatchObject({ app: "text-to-video" });
  });

  it("asks for the video when asked to understand one", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation({ ...input("Understand a video"), app: "video-understanding" })).data;
    vi.advanceTimersByTime(60_000);
    const asked = (await client.getConversation(created.id)).data?.messages[1];
    if (asked?.role !== "agent") throw new Error("expected an agent message");
    expect(asked.generation_ids).toHaveLength(0);
    expect(asked.text).toMatch(/^Attach a video or paste a link/);
  });

  it("starts a shot from an uploaded picture", async () => {
    const storage = memoryStorage();
    const client = createApiClient({ env: { MOCK_ONLY: "1" }, user: { id: "usr_demo_adam", name: "Adam Soffer" }, media: createMediaStore({ records: memoryUploadRecords(), storage }) });
    const ticket = (await client.requestUpload({ kind: "image", name: "tide-pool.jpg", content_type: "image/jpeg", size_bytes: 3 })).data;
    storage.put(ticket.url, new Uint8Array([1, 2, 3]), "image/jpeg");
    const picture = (await client.completeUpload(ticket.id)).data;
    if (!picture) throw new Error("expected the upload to land");
    const created = (await client.createConversation({ ...input("Bring this picture to life."), attachment_ids: [picture.id] })).data;
    vi.advanceTimersByTime(60_000);
    const agent = (await client.getConversation(created.id)).data?.messages[1];
    if (agent?.role !== "agent") throw new Error("expected an agent message");
    expect(agent.steps[0]).toMatchObject({ kind: "plan", title: "Start from your picture" });
    expect(agent.analysis).toBeNull();
    const [generationId] = agent.generation_ids;
    const generation = generationId ? (await client.getGeneration(generationId)).data : null;
    expect(generation?.request).toMatchObject({ app: "image-to-video", first_frame: picture.image });
  });

  it("plans a multi-step job for a larger request", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation(input("A 30-second film for a mug: script, storyboard, shots"))).data;
    vi.advanceTimersByTime(60_000);
    const agent = (await client.getConversation(created.id)).data?.messages[1];
    if (agent?.role !== "agent") throw new Error("expected an agent message");
    expect(agent.steps.map((step) => step.title)).toEqual([
      "Plan the job",
      "Write the script",
      "Draw the storyboard",
      "Generate three shots",
      "Review the shots",
      "Compose the score",
      "Assemble the cut",
    ]);
    expect(agent.generation_ids).toHaveLength(3);
  });

  it("puts a character on screen, starting from their portrait", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation({ ...input("On a rooftop at dusk, looking over the city"), character_slug: "lumen" })).data;
    expect(created.messages[0]).toMatchObject({ role: "user", cast: { slug: "lumen", name: "Lumen", image: "/characters/lumen.webp" } });
    vi.advanceTimersByTime(60_000);
    const agent = (await client.getConversation(created.id)).data?.messages[1];
    if (agent?.role !== "agent") throw new Error("expected an agent message");
    expect(agent.steps[0]).toMatchObject({ kind: "plan", title: "Cast Lumen" });
    expect(agent.steps.find((step) => step.kind === "tool" && step.app === "image-to-video")).toBeDefined();
    const [generationId] = agent.generation_ids;
    const generation = generationId ? (await client.getGeneration(generationId)).data : null;
    expect(generation?.request).toMatchObject({ app: "image-to-video", first_frame: "/characters/lumen.webp" });
  });

  it("plans with the language model the user picked", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation({ ...input("Tracking shot beside a runner at night"), agent_model: "blueclaw/chat/qwen3.8-27b" })).data;
    vi.advanceTimersByTime(60_000);
    const agent = (await client.getConversation(created.id)).data?.messages[1];
    if (agent?.role !== "agent") throw new Error("expected an agent message");
    expect(created.messages[0]).toMatchObject({ role: "user", agent_model: "blueclaw/chat/qwen3.8-27b" });
    expect(agent.steps[0]).toMatchObject({ kind: "plan", app: "blueclaw/chat/qwen3.8-27b" });
  });

  it("ignores a character that doesn't exist", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation({ ...input("Tracking shot beside a runner"), character_slug: "nobody" })).data;
    expect(created.messages[0]).toMatchObject({ role: "user", cast: null });
  });

  it("does not generate for a question", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation(input("What aspect ratio suits a phone?"))).data;
    vi.advanceTimersByTime(10_000);
    const agent = (await client.getConversation(created.id)).data?.messages[1];
    if (agent?.role !== "agent") throw new Error("expected an agent message");
    expect(agent.generation_ids).toHaveLength(0);
    expect(agent.state).toBe("done");
  });

  it("makes a picture when a still is asked for, even one about a film", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation({ ...input("A poster for a summer film festival, two colours"), aspect: "9:16" })).data;
    vi.advanceTimersByTime(60_000);
    const agent = (await client.getConversation(created.id)).data?.messages[1];
    if (agent?.role !== "agent") throw new Error("expected an agent message");
    expect(agent.steps.map((step) => step.app)).toEqual([null, "chat", "text-to-image"]);
    const [generationId] = agent.generation_ids;
    const generation = generationId ? (await client.getGeneration(generationId)).data : null;
    expect(generation?.request).toMatchObject({ kind: "image", app: "text-to-image", aspect: "9:16", duration_seconds: null, resolution: null });
    expect(generation?.state).toBe("succeeded");
  });

  it("talks about a camera instead of filming one", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation(input("What camera should I buy for travel?"))).data;
    vi.advanceTimersByTime(10_000);
    const agent = (await client.getConversation(created.id)).data?.messages[1];
    if (agent?.role !== "agent") throw new Error("expected an agent message");
    expect(agent.generation_ids).toHaveLength(0);
    expect(agent.steps).toHaveLength(1);
  });

  it("asks picture or video for a scene that doesn't say, then makes what is answered", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const created = (await client.createConversation(input("A lighthouse at dusk"))).data;
    vi.advanceTimersByTime(10_000);
    const asked = (await client.getConversation(created.id)).data?.messages[1];
    if (asked?.role !== "agent") throw new Error("expected an agent message");
    expect(asked.generation_ids).toHaveLength(0);
    expect(asked.text).toMatch(/^Should that be a picture or a video\?/);

    await client.sendMessage(created.id, input("A picture"));
    vi.advanceTimersByTime(60_000);
    const made = (await client.getConversation(created.id)).data?.messages[3];
    if (made?.role !== "agent") throw new Error("expected an agent message");
    const [generationId] = made.generation_ids;
    const generation = generationId ? (await client.getGeneration(generationId)).data : null;
    // The picture is of the scene described, not of the words "A picture".
    expect(generation?.request).toMatchObject({ kind: "image", prompt: "A lighthouse at dusk" });
  });

  it("makes nothing an instance doesn't offer", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" }, offers: (app) => app !== "text-to-image" });
    const created = (await client.createConversation(input("A portrait of a sailor, soft window light"))).data;
    vi.advanceTimersByTime(10_000);
    const agent = (await client.getConversation(created.id)).data?.messages[1];
    if (agent?.role !== "agent") throw new Error("expected an agent message");
    expect(agent.generation_ids).toHaveLength(0);
    expect(agent.text).toMatch(/^Pictures aren't offered here/);
  });

  it("lists newest first, continues a conversation and deletes it", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" } });
    const first = (await client.createConversation(input("First shot"))).data;
    vi.advanceTimersByTime(1000);
    const second = (await client.createConversation(input("Second shot"))).data;
    const ids = (await client.listConversations()).data.map((entry) => entry.id);
    expect(ids.indexOf(second.id)).toBeLessThan(ids.indexOf(first.id));

    const continued = (await client.sendMessage(first.id, input("Make it slower"))).data;
    expect(continued?.messages).toHaveLength(4);
    expect((await client.sendMessage("cnv_missing", input("x"))).data).toBeNull();

    expect((await client.deleteConversation(first.id)).data).toBe(true);
    expect((await client.getConversation(first.id)).data).toBeNull();
  });
});

/** An engine that offers a language app and what `apps` names beside it, and answers every chat job with `answer`. */
function engine(answer: string | (() => Response), apps: string[] = ["chat", "text-to-image", "image-to-video"]) {
  const jobs: Array<{ authorization: string | null; body: { app: string; path: string; payload: { messages: Array<{ role: string; content: string }> } } }> = [];
  const fetcher = vi.fn(async (url: URL | string, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    if (path === "/v1/offerings") {
      return Response.json(apps.map((app) => ({ app, modes: ["single-shot"], rate_low: null, rate_high: null, rate_status: "available", stale: false, runner_count: 1, ready_count: 1, observed_at: "2026-11-28T00:00:00Z" })));
    }
    if (path === "/v1/jobs") {
      jobs.push({ authorization: new Headers(init?.headers).get("authorization"), body: JSON.parse(String(init?.body)) });
      return typeof answer === "string" ? Response.json({ choices: [{ message: { role: "assistant", content: answer } }] }) : answer();
    }
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", fetcher);
  return jobs;
}

const live = { engine: { url: "https://engine.example" }, engineToken: "lpk_test_builder", env: {}, describeApps: async () => [{ app: "chat", model: "qwen3.8-27b", context_tokens: 4096 }] };

/** The agent message of a turn, once the model's answer has landed. */
async function settled(client: ReturnType<typeof createApiClient>, conversationId: string, index: number) {
  await vi.waitFor(async () => {
    const message = (await client.getConversation(conversationId)).data?.messages[index];
    if (message?.role !== "agent" || message.steps[0]?.detail === "Working out what this needs.") throw new Error("still deciding");
  });
  vi.advanceTimersByTime(60_000);
  const message = (await client.getConversation(conversationId)).data?.messages[index];
  if (message?.role !== "agent") throw new Error("expected an agent message");
  return message;
}

describe("conversations (the language model decides)", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("answers in the model's words, as the signed-in builder, and makes nothing", async () => {
    const jobs = engine("reply\nA 9:16 frame suits a phone held upright.");
    const client = createApiClient(live);
    const created = await client.createConversation(input("What aspect ratio suits a phone?"));
    expect(created.source).toBe("live");
    const working = created.data.messages[1];
    expect(working).toMatchObject({ role: "agent", state: "working", steps: [{ title: "Read the request", state: "running" }] });

    const agent = await settled(client, created.data.id, 1);
    expect(agent).toMatchObject({ state: "done", text: "A 9:16 frame suits a phone held upright.", generation_ids: [] });
    // The one step is the model's own work, named for the app that did it.
    expect(agent.steps).toMatchObject([{ kind: "plan", app: "chat", state: "done" }]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ authorization: "Bearer lpk_test_builder", body: { app: "chat", path: "/v1/chat/completions" } });
    expect(jobs[0]?.body.payload.messages.at(-1)).toEqual({ role: "user", content: "What aspect ratio suits a phone?" });
  });

  it("shows the model the conversation so far, in the form it answers in", async () => {
    const jobs = engine("ask\nShould that be a picture or a video?", ["chat", "blueclaw/chat/qwen3.8-27b"]);
    const client = createApiClient(live);
    const created = (await client.createConversation(input("A lighthouse at dusk"))).data;
    expect((await settled(client, created.id, 1)).text).toBe("Should that be a picture or a video?");

    await client.sendMessage(created.id, { ...input("A video"), agent_model: "blueclaw/chat/qwen3.8-27b" });
    await settled(client, created.id, 3);
    expect(jobs[1]?.body.app).toBe("blueclaw/chat/qwen3.8-27b");
    expect(jobs[1]?.body.payload.messages.slice(1)).toEqual([
      { role: "user", content: "A lighthouse at dusk" },
      { role: "assistant", content: "ask\nShould that be a picture or a video?" },
      { role: "user", content: "A video" },
    ]);
  });

  it("asks its own question when the model chose to ask and wrote none, and reads that back next time", async () => {
    const jobs = engine("ask");
    const client = createApiClient(live);
    const created = (await client.createConversation(input("A lighthouse at dusk"))).data;
    const agent = await settled(client, created.id, 1);
    expect(agent.text).toMatch(/^Should that be a picture or a video\?/);
    expect(agent.generation_ids).toHaveLength(0);

    await client.sendMessage(created.id, input("A picture"));
    await settled(client, created.id, 3);
    expect(jobs[1]?.body.payload.messages[2]?.content).toMatch(/^ask\nShould that be a picture or a video\?/);
  });

  it("gives up on a decision that never lands, such as one a restart cut off", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const client = createApiClient(live);
    const created = (await client.createConversation(input("What aspect ratio suits a phone?"))).data;
    expect(created.messages[1]).toMatchObject({ state: "working" });
    vi.advanceTimersByTime(4 * 60_000);
    const agent = (await client.getConversation(created.id)).data?.messages[1];
    expect(agent).toMatchObject({ state: "done", generation_ids: [] });
    expect(agent?.role === "agent" ? agent.text : null).toMatch(/didn't answer/);
  });

  it("says so and makes nothing when the model doesn't answer", async () => {
    engine(() => Response.json({ error: "no capacity" }, { status: 503 }));
    const client = createApiClient(live);
    const created = (await client.createConversation(input("Tracking shot beside a runner at night"))).data;
    const agent = await settled(client, created.id, 1);
    expect(agent).toMatchObject({ state: "done", generation_ids: [] });
    expect(agent.text).toMatch(/didn't answer, so I haven't made anything/);
  });

  it("submits no job, and says chat isn't available, when nothing on the network can answer", async () => {
    const jobs = engine("reply\nunused", ["text-to-image"]);
    const client = createApiClient(live);
    const created = (await client.createConversation(input("What aspect ratio suits a phone?"))).data;
    const agent = await settled(client, created.id, 1);
    expect(agent).toMatchObject({ state: "done", generation_ids: [], steps: [{ detail: "No model is available to run the agent." }] });
    expect(agent.text).toMatch(/^Chat isn't available right now/);
    expect(jobs).toHaveLength(0);
  });

  it("answers again in the same conversation once a model is back", async () => {
    engine("reply\nunused", []);
    const client = createApiClient(live);
    const created = (await client.createConversation(input("What aspect ratio suits a phone?"))).data;
    await settled(client, created.id, 1);
    const jobs = engine("reply\n9:16.", ["blueclaw/chat/qwen3.8-27b"]);
    await client.sendMessage(created.id, input("And now?"));
    expect((await settled(client, created.id, 3)).text).toBe("9:16.");
    expect(jobs[0]?.body.app).toBe("blueclaw/chat/qwen3.8-27b");
  });

  it("says so when the model that was picked has gone, and doesn't use another", async () => {
    const jobs = engine("reply\nunused");
    const client = createApiClient(live);
    const created = (await client.createConversation({ ...input("What aspect ratio suits a phone?"), agent_model: "blueclaw/chat/qwen3.8-27b" })).data;
    expect((await settled(client, created.id, 1)).text).toMatch(/That model isn't available right now/);
    expect(jobs).toHaveLength(0);
  });

  it("names the model as its runner does, which the chat profile requires, and never guesses one", async () => {
    const jobs = engine("reply\nYes.", ["someone/chat/gemma4-26b"]);
    const send = async (model: string | null) => {
      const client = createApiClient({ ...live, describeApps: async () => (model ? [{ app: "someone/chat/gemma4-26b", model, context_tokens: null }] : []) });
      await settled(client, (await client.createConversation(input("Are you there?"))).data.id, 1);
      return (jobs.at(-1)?.body.payload as { model?: string } | undefined)?.model;
    };
    expect(await send("gemma4:26b")).toBe("gemma4:26b");
    expect(await send(null)).toBeUndefined();
    expect(await send("gemma4:26b or gemma4:27b")).toBeUndefined();
  });

  it("doesn't ask the model about what was attached or cast: that already says what to make", async () => {
    const jobs = engine("reply\nunused");
    const client = createApiClient(live);
    const created = (await client.createConversation({ ...input("On a rooftop at dusk"), character_slug: "lumen" })).data;
    vi.advanceTimersByTime(60_000);
    const agent = (await client.getConversation(created.id)).data?.messages[1];
    if (agent?.role !== "agent") throw new Error("expected an agent message");
    // Nothing here makes a video as a real job yet, so it is said, whatever is on offer.
    expect(agent).toMatchObject({ generation_ids: [], text: expect.stringMatching(/portrait needs a video capability/) });
    expect(jobs).toHaveLength(0);
  });

  it("stays on the mock agent, and its models, without a builder key or in mock-only mode", async () => {
    const jobs = engine("reply\nunused");
    for (const options of [{ ...live, engineToken: undefined }, { ...live, env: { MOCK_ONLY: "1" } }]) {
      const { engineToken, ...rest } = options;
      const client = createApiClient({ ...rest, ...(engineToken ? { engineToken } : {}) });
      expect((await client.createConversation(input("What aspect ratio suits a phone?"))).source).toBe("mock");
      expect((await client.listAgentModels()).source).toBe("mock");
    }
    expect(jobs).toHaveLength(0);
    expect((await createApiClient(live).listAgentModels())).toMatchObject({ source: "live", data: [{ app: "chat", model: "qwen3.8-27b" }] });
  });
});

describe("where conversations are kept", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  const adam = { id: "usr_adam", name: "Adam" };
  const sam = { id: "usr_sam", name: "Sam" };

  it("keeps each person's chats to themselves, in a personal account too", async () => {
    const conversations = memoryConversations();
    const mine = createApiClient({ env: { MOCK_ONLY: "1" }, user: adam, conversations });
    const theirs = createApiClient({ env: { MOCK_ONLY: "1" }, user: sam, conversations });
    const created = (await mine.createConversation(input("What aspect ratio suits a phone?"))).data;
    expect((await theirs.listConversations()).data).toEqual([]);
    expect((await theirs.getConversation(created.id)).data).toBeNull();
    expect((await theirs.sendMessage(created.id, input("And for a laptop?"))).data).toBeNull();
    expect((await theirs.deleteConversation(created.id)).data).toBe(false);
    expect((await mine.listConversations()).data.map((entry) => entry.id)).toEqual([created.id]);
  });

  it("forgets a conversation an hour after its last message, unless the instance keeps chats", async () => {
    const forgetting = createApiClient({ env: { MOCK_ONLY: "1" }, user: adam, conversations: memoryConversations() });
    const keeping = createApiClient({ env: { MOCK_ONLY: "1" }, user: adam, conversations: memoryConversations(), keepConversations: true });
    const gone = (await forgetting.createConversation(input("What aspect ratio suits a phone?"))).data;
    const kept = (await keeping.createConversation(input("What aspect ratio suits a phone?"))).data;

    vi.advanceTimersByTime(CONVERSATION_IDLE_MS - 60_000);
    expect((await forgetting.getConversation(gone.id)).data).not.toBeNull();
    vi.advanceTimersByTime(2 * 60_000);
    expect((await forgetting.getConversation(gone.id)).data).toBeNull();
    expect((await forgetting.listConversations()).data).toEqual([]);

    vi.advanceTimersByTime(30 * 24 * 60 * 60_000);
    expect((await keeping.getConversation(kept.id)).data).not.toBeNull();
  });

  it("carries on from the history a device kept, once the instance has forgotten the conversation", async () => {
    const client = createApiClient({ env: { MOCK_ONLY: "1" }, user: adam, conversations: memoryConversations() });
    const history = [
      { id: "msg_a", role: "user" as const, text: "What aspect ratio suits a phone?", created_at: "2026-11-28T10:00:00Z" },
      { id: "msg_b", role: "agent" as const, text: "9:16, held upright.", created_at: "2026-11-28T10:00:02Z" },
    ];
    // Without the history there is nothing to carry on from.
    expect((await client.sendMessage("cnv_from_device", input("And for a laptop?"))).data).toBeNull();

    const resumed = (await client.sendMessage("cnv_from_device", { ...input("And for a laptop?"), history })).data;
    expect(resumed?.id).toBe("cnv_from_device");
    expect(resumed?.title).toBe("What aspect ratio suits a phone?");
    // The messages keep the device's ids, so the device can match them with its own copies.
    expect(resumed?.messages.slice(0, 2)).toMatchObject([{ id: "msg_a", role: "user" }, { id: "msg_b", role: "agent", state: "done", text: "9:16, held upright." }]);
    expect(resumed?.messages.at(-2)).toMatchObject({ role: "user", text: "And for a laptop?" });
  });

  it("never takes over someone else's conversation by sending its id with a history", async () => {
    const conversations = memoryConversations();
    const mine = createApiClient({ env: { MOCK_ONLY: "1" }, user: adam, conversations });
    const theirs = createApiClient({ env: { MOCK_ONLY: "1" }, user: sam, conversations });
    const created = (await mine.createConversation(input("What aspect ratio suits a phone?"))).data;
    const history = [{ id: "msg_x", role: "user" as const, text: "Hello", created_at: "2026-11-28T10:00:00Z" }];
    expect((await theirs.sendMessage(created.id, { ...input("Hi"), history })).data).toBeNull();
    expect((await mine.getConversation(created.id)).data?.messages[0]).toMatchObject({ text: "What aspect ratio suits a phone?" });
  });
});

it("restores device history for two voice turns and keeps the restored conversation private", async () => {
  const conversations = memoryConversations();
  const asUser = (id: string) => createApiClient({ conversations, user: { id, name: id }, env: { MOCK_ONLY: "1" } });
  const john = asUser("john");
  const thread = await john.startVoiceChat();
  await conversations.delete(thread.id);
  const prior = { id: "original", role: "user" as const, text: "Earlier message", created_at: new Date().toISOString() };
  expect(await john.resumeVoiceChat(thread.id, [prior])).toBe(true);
  expect(await asUser("other").resumeVoiceChat(thread.id, [prior])).toBe(false);
  for (const id of ["first", "second"]) {
    await john.saveVoiceLine(thread.id, { ...prior, id, text: id });
    await john.saveVoiceLine(thread.id, { ...prior, id: id + "-reply", role: "agent", text: "answer" }, id);
  }
  const reloaded = (await asUser("john").getConversation(thread.id)).data;
  expect(reloaded?.messages.map(message => message.id)).toEqual(["original", "first", "first-reply", "second", "second-reply"]);
});
