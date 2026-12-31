import { afterEach, describe, expect, it, vi } from "vitest";

import { memoryKeyNoticeStore, type GenerationNotice, type SendNotice } from "../key-notices";
import { NOTICE_RETRY_AFTER_MS, followAwaited, sendNotices } from "./notices";
import { memoryGenerations, type GenerationRecord } from "./store";

const START = Date.parse("2026-12-25T12:00:00Z");
const iso = (ms: number): string => new Date(ms).toISOString();
const made = (id: string, extra: Partial<GenerationRecord> = {}): GenerationRecord => ({
  id, user_id: "shared-key-1", workspace_id: null, api_key_id: "key_1", app: "text-to-image", job_id: `job_${id}`,
  submission: { app: "text-to-image", path: "/v1/images/generations", method: "POST", mode: "async", payload: { prompt: "A lighthouse" }, timeout_s: 120, max_attempts: 2, operation_ref: id },
  profile: "openai.images.v1", request: { kind: "image", app: "text-to-image", prompt: "A lighthouse", aspect: "1:1", duration_seconds: null, resolution: null }, inputs: [], handed: null,
  state: "running", failure_code: null, paid: false, media_id: null, result_expires_at: null, checked_at: null, collecting_until: null, created_at: iso(START), started_at: null, ended_at: null, settle_at: null, given_back_at: null, notice_at: iso(START), notice_failures: 0, held_at: null, sent_at: null,
  ...extra,
});
const address = (n: number) => ({ keyId: `key_${n}`, accountId: `shared-key-${n}`, url: `https://app${n}.example/done`, secret: "whsec_x" });

async function setUp(answer: (url: string) => Promise<{ sent: true } | { sent: false; problem: string }>, addresses = [address(1)]) {
  let time = START;
  const store = memoryGenerations();
  const notices = memoryKeyNoticeStore();
  for (const entry of addresses) await notices.put(entry, new URL(entry.url).host);
  const calls: Array<{ url: string; id: string; notice: GenerationNotice }> = [];
  const send: SendNotice = async ({ url }, id, notice) => {
    calls.push({ url, id, notice });
    return answer(url);
  };
  return { store, notices, calls, wait: (ms: number) => (time += ms), round: () => sendNotices({ store, notices, addresses, send, now: () => time }) };
}

describe("telling an app that something has ended", () => {
  it("says which and how, once, and none of what was asked for", async () => {
    const { store, notices, calls, round, wait } = await setUp(async () => ({ sent: true }));
    await store.insert(made("gen_1"), 9);
    await round();
    expect(calls).toEqual([]);
    await store.change("gen_1", { state: "succeeded", media_id: "med_1", ended_at: iso(START) });
    await round();
    wait(10 * 60_000);
    await round();
    expect(calls).toEqual([{ url: "https://app1.example/done", id: "msg_gen_1", notice: { type: "generation.succeeded", timestamp: iso(START), data: { id: "gen_1", state: "succeeded", media_id: "med_1", failure_code: null } } }]);
    expect(JSON.stringify(calls)).not.toContain("lighthouse");
    expect((await notices.states()).key_1).toMatchObject({ problem: null });
  });

  it("tries one that didn't arrive again under the same id, less and less often, and then gives up", async () => {
    const { store, notices, calls, round, wait } = await setUp(async () => ({ sent: false, problem: "the server answered 503" }));
    await store.insert(made("gen_1"), 9);
    await store.change("gen_1", { state: "failed", failure_code: "failed", ended_at: iso(START) });
    await round();
    for (const pause of NOTICE_RETRY_AFTER_MS) {
      const before = calls.length;
      wait(pause - 1);
      await round();
      expect(calls).toHaveLength(before);
      wait(1);
      await round();
      expect(calls).toHaveLength(before + 1);
    }
    wait(24 * 60 * 60_000);
    await round();
    expect(calls).toHaveLength(NOTICE_RETRY_AFTER_MS.length + 1);
    expect(new Set(calls.map((call) => call.id))).toEqual(new Set(["msg_gen_1"]));
    expect((await notices.states()).key_1?.problem).toBe("the server answered 503");
    expect((await store.get("gen_1"))?.notice_at).toBeNull();
  });

  it("isn't held up by another app's server that never answers, and tells more than one batch", async () => {
    const { store, calls, round } = await setUp((url) => (url.includes("app2") ? new Promise(() => undefined) : Promise.resolve({ sent: true })), [address(2), address(1)]);
    await store.insert(made("gen_slow", { user_id: "shared-key-2" }), 999);
    await store.change("gen_slow", { state: "succeeded", ended_at: iso(START) });
    for (let index = 0; index < 250; index += 1) {
      await store.insert(made(`gen_${index}`), 999);
      await store.change(`gen_${index}`, { state: "succeeded", ended_at: iso(START) });
    }
    void round();
    await vi.waitFor(() => expect(calls.filter((call) => call.url.includes("app1"))).toHaveLength(250));
  });
});

describe("following what apps wait for", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks about those accounts' work with their own engine key, and nobody else's", async () => {
    const asked: Array<[string, string | null]> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: URL | string, init?: RequestInit) => {
      asked.push([new URL(String(url)).pathname, new Headers(init?.headers).get("authorization")]);
      return Response.json({ id: "job", state: "failed", failure: { kind: "no_capacity", reason: null, payment_sent: false }, attempts: [] });
    }));
    const store = memoryGenerations();
    await store.insert(made("gen_1"), 9);
    await store.insert(made("gen_2"), 9);
    await store.insert(made("gen_adam", { user_id: "usr_adam" }), 9);
    const keyOf = vi.fn(async (id: string) => `lpk_${id}`);
    await followAwaited({ store, media: { keepMade: vi.fn() }, engineUrl: "https://engine.example", keyOf, accountIds: ["shared-key-1"], now: () => START });
    expect(asked.map(([, token]) => token)).toEqual(["Bearer lpk_shared-key-1", "Bearer lpk_shared-key-1"]);
    expect(keyOf).toHaveBeenCalledTimes(1);
    expect(await store.get("gen_1")).toMatchObject({ state: "failed", failure_code: "no_capacity", notice_at: iso(START) });
    expect((await store.get("gen_adam"))?.state).toBe("running");
  });
});
