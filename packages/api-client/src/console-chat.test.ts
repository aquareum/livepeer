import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApiClient, memoryConversations, type AgentMessage, type ApiClient, type Desk } from "./index";

const input = (text: string) => ({ text, app: null, aspect: "16:9" as const, duration_seconds: 5 });
const run = vi.fn(async () => ({ title: "Read 4 jobs", detail: "Today", text: "3 failed.", said: "3 of 4 jobs failed today.", rows: [{ label: "Sam", note: null, value: "9:00 AM" }], jobs: ["job_1"] }));
const desk: Desk = { lookups: [{ name: "jobs", about: "what ran", doing: "Looking at the jobs", asked: /jobs/i, run }], page: null, places: [], key: async () => "never-asked-for" };

describe("the console's chat on sample data", () => {
  let store: ReturnType<typeof memoryConversations>;
  let console_: ApiClient;
  let studio: ApiClient;
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    run.mockClear();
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

  it("changes nothing when asked to", async () => {
    const { id } = (await console_.createConversation(input("Send 0.1 ETH to my wallet"))).data;
    expect((await answer(id)).text).toMatch(/can’t change anything/);
    expect(run).not.toHaveBeenCalled();
  });
});
