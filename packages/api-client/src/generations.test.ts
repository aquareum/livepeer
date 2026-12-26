import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockSharedKeys } from "./mock/shared-keys";
import { forgetStoredGenerations } from "./mock/store";
import { GenerationRefused, NotAvailable, OPEN_GENERATIONS_LIMIT, createApiClient, createMockProvider, createOperatorClient, mockProvider, type GenerationRequest } from "./index";

const adam = { id: "usr_demo_adam", name: "Adam Soffer" };
const picture = (prompt = "A lighthouse at dusk"): GenerationRequest => ({ kind: "image", app: "text-to-image", prompt, aspect: "1:1", duration_seconds: null, resolution: null });
const video = (seconds = 5): GenerationRequest => ({ kind: "video", app: "text-to-video", prompt: "The tide comes in", aspect: "16:9", duration_seconds: seconds, resolution: "720p" });
const mockOnly = (more: Parameters<typeof createApiClient>[0] = {}) => createApiClient({ env: { MOCK_ONLY: "1" }, user: adam, provider: createMockProvider(), ...more });
const refused = (code: GenerationRefused["code"]) => expect.objectContaining({ name: "GenerationRefused", code });

beforeEach(() => {
  forgetStoredGenerations();
  // Half past, because the sample jobs are stamped on the hour: one that began while a test ran would be newer than what the test made.
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date().setMinutes(30, 0, 0) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a generation, start to finish", () => {
  it("waits, is made, and becomes a library item, with no percentage made up along the way", async () => {
    const api = mockOnly();
    const made = (await api.createGeneration(picture())).data;
    expect(made).toMatchObject({ state: "queued", progress: null, typical_seconds: 3, credits_charged: 2, credits_final: false, failure: null, media_id: null });

    vi.advanceTimersByTime(2000);
    expect((await api.getGeneration(made.id)).data).toMatchObject({ state: "running", progress: null });

    vi.advanceTimersByTime(4000);
    const done = (await api.getGeneration(made.id)).data;
    expect(done).toMatchObject({ state: "succeeded", credits_final: true, media_id: `med_${made.id}` });
    expect((await api.listMedia()).data.some((item) => item.id === done?.media_id)).toBe(true);
  });

  it("ends without a result, and without a charge, when the job fails", async () => {
    const api = mockOnly();
    const made = (await api.createGeneration(picture("A lighthouse #fail"))).data;
    vi.advanceTimersByTime(6000);
    expect((await api.getGeneration(made.id)).data).toMatchObject({ state: "failed", credits_charged: 0, credits_final: true, media_id: null, failure: { code: "failed" } });
  });
});

describe("the agent, when what it started fails", () => {
  it("says nothing came of it, where it would have said here it is", async () => {
    const api = mockOnly();
    const sent = { text: "Make a picture of a lighthouse in a storm #fail", app: null, aspect: "1:1" as const, duration_seconds: 5 };
    const created = (await api.createConversation(sent)).data;
    vi.advanceTimersByTime(30_000);
    const agent = (await api.getConversation(created.id)).data?.messages[1];
    if (agent?.role !== "agent") throw new Error("expected the agent's turn");
    expect(agent.state).toBe("done");
    expect(agent.generation_ids).toHaveLength(1);
    expect(agent.text).toMatch(/didn't work/);
    expect(agent.text).not.toMatch(/Here's the picture/);
  });

  it("says it was cancelled when the person cancelled all of it", async () => {
    const api = mockOnly();
    const created = (await api.createConversation({ text: "Make a picture of a lighthouse in a storm #wait", app: null, aspect: "1:1", duration_seconds: 5 })).data;
    vi.advanceTimersByTime(10_000);
    const working = (await api.getConversation(created.id)).data?.messages[1];
    if (working?.role !== "agent") throw new Error("expected the agent's turn");
    await api.cancelGeneration(working.generation_ids[0] ?? "");
    const agent = (await api.getConversation(created.id)).data?.messages[1];
    expect(agent?.role === "agent" ? agent.text : null).toMatch(/You cancelled that/);
  });
});

describe("cancelling", () => {
  it("cancels a job that is still waiting, for nothing, and answers the same a second time", async () => {
    const api = mockOnly();
    const made = (await api.createGeneration(picture("A lighthouse #wait"))).data;
    vi.advanceTimersByTime(5000);
    const cancelled = (await api.cancelGeneration(made.id)).data;
    expect(cancelled).toMatchObject({ state: "failed", credits_charged: 0, credits_final: true, failure: { code: "cancelled" } });
    expect((await api.cancelGeneration(made.id)).data).toEqual(cancelled);

    vi.advanceTimersByTime(120_000);
    expect((await api.getGeneration(made.id)).data?.failure?.code).toBe("cancelled");
  });

  it("can't stop one a runner already has", async () => {
    const api = mockOnly();
    const made = (await api.createGeneration(picture())).data;
    vi.advanceTimersByTime(2000);
    await expect(api.cancelGeneration(made.id)).rejects.toEqual(refused("already_started"));
    expect((await api.getGeneration(made.id)).data?.state).toBe("running");
  });

  it("answers nothing for a generation that isn't the account's", async () => {
    const provider = createMockProvider();
    const made = (await mockOnly({ provider }).createGeneration(picture("A lighthouse #wait"))).data;
    expect((await mockOnly({ provider, workspaceId: "wsp_northlight" }).cancelGeneration(made.id)).data).toBeNull();
    expect((await mockOnly({ provider }).cancelGeneration("gen_nothing")).data).toBeNull();
  });
});

describe("what is in flight", () => {
  it("lists an account's generations newest first, and only the open ones when asked", async () => {
    const provider = createMockProvider();
    const api = mockOnly({ provider });
    const first = (await api.createGeneration(picture("First"))).data;
    vi.advanceTimersByTime(10_000);
    const second = (await api.createGeneration(picture("Second #wait"))).data;
    await mockOnly({ provider, workspaceId: "wsp_northlight" }).createGeneration(picture("Theirs #wait"));

    expect((await api.listGenerations()).data.map((entry) => entry.id)).toEqual([second.id, first.id]);
    expect((await api.listGenerations({ open: true })).data.map((entry) => entry.id)).toEqual([second.id]);
    // A finished one found by listing is in the library, as one found by reading it is.
    expect((await api.listMedia()).data.some((item) => item.id === `med_${first.id}`)).toBe(true);
  });

  it("keeps each person's own work apart", async () => {
    const provider = createMockProvider();
    const mine = (await mockOnly({ provider }).createGeneration(picture("Mine #wait"))).data;
    const ines = mockOnly({ provider, user: { id: "usr_demo_ines", name: "Inés Castellanos" } });
    expect((await ines.listGenerations()).data).toEqual([]);
    await ines.createGeneration(picture("Hers #wait"));
    expect((await mockOnly({ provider }).listGenerations({ open: true })).data.map((entry) => entry.id)).toEqual([mine.id]);
  });

  it(`refuses a job past ${OPEN_GENERATIONS_LIMIT} in flight, and takes one again when a place frees`, async () => {
    const api = mockOnly();
    const open = [];
    for (let index = 0; index < OPEN_GENERATIONS_LIMIT; index += 1) open.push((await api.createGeneration(picture(`Shot ${index} #wait`))).data);
    await expect(api.createGeneration(picture())).rejects.toEqual(refused("too_many_in_progress"));
    await api.cancelGeneration(open[0]?.id ?? "");
    expect((await api.createGeneration(picture())).data.state).toBe("queued");
  });
});

describe("the price, before anything starts", () => {
  it("quotes a draft and says the balance covers it", async () => {
    expect((await mockOnly().quoteGeneration(picture())).data).toEqual({ credits: 2, approximate: false, affordable: true });
  });

  it("says when the balance doesn't cover it, and starts nothing", async () => {
    // Adam has $24.80 left of his allowance, which at ten credits a dollar is 248. Thirty seconds at 1080p, at ten times what the network charges, is 384.
    const api = mockOnly({ pricing: { creditsPerUsd: 10, default: 10 } });
    const long = { ...video(30), resolution: "1080p" as const };
    expect((await api.quoteGeneration(long)).data).toMatchObject({ credits: 384, affordable: false });
    await expect(api.createGeneration(long)).rejects.toEqual(refused("insufficient_credits"));
    expect((await api.listGenerations()).data).toEqual([]);
  });
});

describe("a job on sample data, to the people who run the instance", () => {
  const cost = { creditsPerUsd: 100, default: 1, inDollars: true };

  it("is priced at what the network charges where nothing is sold, and at the markup where it is", async () => {
    expect((await mockOnly({ pricing: cost }).quoteGeneration(video())).data.credits).toBe(40);
    expect((await mockOnly().quoteGeneration(video())).data.credits).toBe(52);
    const { summary } = (await mockOnly({ pricing: cost }).getUsage()).data;
    expect(summary.credits).toBe(Math.round(Number(summary.wholesale.amount) * 100));
  });

  it("is among the jobs and costs, and comes out of the budget of whoever ran it", async () => {
    const provider = createMockProvider();
    const operator = createOperatorClient({ provider, env: { MOCK_ONLY: "1" }, pricing: cost });
    const grant = (await provider.budgets.listGrants())[0]!;
    await provider.budgets.provisionAllocation({ userId: "shared-key-mine", grantId: grant.id, amount: { amount: "5.00", currency: "USD" } });
    const api = mockOnly({ provider, pricing: cost, user: { id: "shared-key-mine", name: "Mine" } });
    const made = (await api.createGeneration(video())).data;
    expect((await operator.listJobs(5)).data[0]).toMatchObject({ id: made.id, actor_id: "shared-key-mine", app: "text-to-video", state: "queued", attempts: [] });
    expect((await provider.budgets.getAllocation("shared-key-mine"))!.spent.amount).toBe("0.00");

    vi.advanceTimersByTime(12_000);
    expect((await operator.listJobs(5)).data[0]).toMatchObject({ id: made.id, state: "succeeded" });
    expect((await provider.budgets.getAllocation("shared-key-mine"))).toMatchObject({ spent: { amount: "0.40" }, available: { amount: "4.60" } });
    expect(Number((await provider.budgets.listGrants())[0]!.spent.amount)).toBeCloseTo(Number(grant.spent.amount) + 0.4);
    expect((await api.listJobs()).data).toMatchObject([{ id: made.id, cost_usd: "0.400000" }]);
  });

  it("is a shared key's own when a shared key ran it, not anybody's", async () => {
    const { id, secret } = await mockSharedKeys().createShared({ label: "Website", madeBy: adam.id, accountId: "shared-key-website" });
    expect((await mockOnly().verifyApiKey(secret)).data).toMatchObject({ id, user_id: "shared-key-website", workspace_id: null });
  });

  it("is held to a budget set by another copy of this package, as a server framework loads one for pages and one for its API", async () => {
    vi.resetModules();
    const pages = await import("./index");
    expect(pages.mockProvider).not.toBe(mockProvider);
    expect(pages.mockProvider()).toBe(mockProvider());
  });

  it("costs nothing when it failed or was cancelled", async () => {
    const provider = createMockProvider();
    const api = mockOnly({ provider });
    await api.createGeneration(picture("A lighthouse #fail"));
    const waiting = (await api.createGeneration(picture("A lighthouse #wait"))).data;
    await api.cancelGeneration(waiting.id);
    vi.advanceTimersByTime(6000);
    expect((await provider.budgets.getAllocation(adam.id))!.spent.amount).toBe("25.20");
    const jobs = (await createOperatorClient({ provider, env: { MOCK_ONLY: "1" }, pricing: cost }).listJobs(5)).data.filter((job) => job.id.startsWith("gen_"));
    expect(jobs.map((job) => [job.state, job.attempts.length, job.failure?.reason ?? null])).toEqual(expect.arrayContaining([["failed", 0, "cancelled"], ["failed", 0, null]]));
  });
});

describe("an instance on the network", () => {
  const offering = (app: string) => ({ app, modes: ["single-shot"], rate_low: null, rate_high: null, rate_status: "available", stale: false, runner_count: 1, ready_count: 1, observed_at: "2026-11-29T00:00:00Z" });
  const onNetwork = (apps: string[]) => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL | string) => (new URL(String(url)).pathname === "/v1/offerings" ? Response.json(apps.map(offering)) : new Response(null, { status: 404 }))));
    return createApiClient({ env: {}, engine: { url: "https://engine.example" }, user: adam, provider: createMockProvider() });
  };

  it("starts nothing for a capability no runner offers, which the engine would leave waiting for an hour", async () => {
    await expect(onNetwork(["chat", "text-to-image"]).createGeneration(video())).rejects.toBeInstanceOf(NotAvailable);
  });

  it("makes nothing up for someone with no key, and shows them no sample library", async () => {
    const api = onNetwork(["text-to-image"]);
    await expect(api.createGeneration(picture())).rejects.toBeInstanceOf(NotAvailable);
    expect((await api.listMedia()).data).toEqual([]);
  });

  it("doesn't answer a question about a video with a sample", async () => {
    await expect(onNetwork(["chat"]).analyseVideo({ source: "https://example.test/clip.mp4", question: "What happens?" })).rejects.toBeInstanceOf(NotAvailable);
  });

  it("still answers with a sample on a mock-only instance", async () => {
    expect((await mockOnly().analyseVideo({ source: "https://example.test/clip.mp4", question: "What happens?" })).data.summary).toBeTruthy();
  });
});

describe("the same reference, sent again", () => {
  it("answers with the generation it started, also when several arrive at once", async () => {
    const api = mockOnly();
    const made = await Promise.all(Array.from({ length: 6 }, () => api.createGeneration(picture(), "shot-1")));
    expect(new Set(made.map(({ data }) => data.id)).size).toBe(1);
    expect((await api.createGeneration(picture(), "shot-1")).data.id).toBe(made[0]?.data.id);
    expect((await api.listGenerations()).data).toHaveLength(1);
    expect((await api.createGeneration(picture())).data.id).not.toBe(made[0]?.data.id);
  });

  it("is refused for a different request, and is each account's own", async () => {
    const provider = createMockProvider();
    const api = mockOnly({ provider });
    const mine = (await api.createGeneration(picture(), "shot-1")).data;
    await expect(api.createGeneration(picture("A harbour"), "shot-1")).rejects.toEqual(refused("operation_ref_conflict"));
    expect((await mockOnly({ provider, workspaceId: "wsp_northlight" }).createGeneration(picture("A harbour"), "shot-1")).data.id).not.toBe(mine.id);
  });
});
