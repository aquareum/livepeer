import { memoryStorage } from "@livepeer/storage/memory";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createMediaStore, memoryGenerations, memoryUploadRecords } from "../index";
import type { GenerationRequest } from "../types";
import { createFollower } from "./follow";
import { UnreadableAnswer } from "./profiles";
import { askSession, callable, knownProfile, sessionRequest } from "./session";
import type { GenerationRecord } from "./store";

const APP = "storyboard/fal-flux-schnell";
const VIDEO = "storyboard/fal-grok-imagine-lite-t2v";
const picture: GenerationRequest = { kind: "image", app: APP, prompt: "A lighthouse at dusk", aspect: "16:9", duration_seconds: null, resolution: null };
const OPENED = { app_url: "https://abc.orch.example", control_url: "https://api.orch.example/apps/r-1/session/session_1", session_id: "session_1" };
const opened = (value: unknown = OPENED) => new TextEncoder().encode(JSON.stringify(value));
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
const MP4 = Uint8Array.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 1, 2, 3, 4]);

type Answer = { status: number; body?: unknown; bytes?: Uint8Array } | "lost";

/** A session as the control center's runners answer, and the host its file is on. */
function session(start: { state: string; file?: Uint8Array } = { state: "reserved" }) {
  const state = { ...start, file: start.file ?? JPEG, override: null as ((call: string) => Answer | null) | null };
  const calls: Array<{ call: string; body: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const call = `${init?.method ?? "GET"} ${url.host}${url.pathname}`;
    calls.push({ call, body: init?.body ? JSON.parse(String(init.body)) : null });
    const forced = state.override?.(call) ?? null;
    if (forced === "lost") throw new TypeError("fetch failed");
    const answer: Answer = forced ?? (() => {
      if (call === "POST abc.orch.example/generate") {
        if (state.state === "reserved") state.state = "submitting";
        return { status: 202, body: { session_id: "session_1", state: state.state } };
      }
      if (call === "GET abc.orch.example/result") return state.state === "completed" ? { status: 200, body: { url: "https://cdn.example/files/a.jpg", model_id: "m" } } : { status: 202, body: { state: state.state } };
      if (call === "GET cdn.example/files/a.jpg") return { status: 200, bytes: state.file };
      if (call.endsWith("/stop")) return { status: 200, body: { ok: true } };
      return { status: 404, body: { error: "proxy not found" } };
    })();
    return new Response(answer.bytes ? Buffer.from(answer.bytes) : JSON.stringify(answer.body), { status: answer.status });
  }));
  return { state, calls, called: () => calls.map((entry) => entry.call) };
}

afterEach(() => vi.unstubAllGlobals());

describe("what a session is sent", () => {
  it("is the model's id and the request as that model's own input", () => {
    expect(sessionRequest(APP, picture)).toEqual({ model_id: "fal-ai/flux/schnell", prompt: "A lighthouse at dusk", image_size: "landscape_16_9", num_images: 1 });
    expect(sessionRequest(VIDEO, { ...picture, kind: "video", app: VIDEO, aspect: "9:16", duration_seconds: 10, resolution: "720p" })).toEqual({ model_id: "xai/grok-imagine-video/v1.5/lite/text-to-video", prompt: "A lighthouse at dusk", aspect_ratio: "9:16", duration: 10, resolution: "720p" });
    expect(sessionRequest("storyboard/fal-grok-imagine-video-t2v", { ...picture, kind: "video", app: "storyboard/fal-grok-imagine-video-t2v", aspect: "16:9", duration_seconds: 5, resolution: "720p" })).toEqual({ model_id: "xai/grok-imagine-video/v1.5/text-to-video", prompt: picture.prompt, aspect_ratio: "16:9", duration: 5, resolution: "720p" });
    // Ray is only ever asked for five seconds: ten would outlast the session.
    expect(sessionRequest("storyboard/fal-ray-32-t2v", { ...picture, kind: "video", app: "storyboard/fal-ray-32-t2v", aspect: "9:16", duration_seconds: 10, resolution: "1080p" })).toEqual({ model_id: "luma/agent/ray/v3.2/text-to-video", prompt: picture.prompt, aspect_ratio: "9:16", duration: "5s", resolution: "1080p" });
    expect(sessionRequest(VIDEO, { ...picture, kind: "video", app: VIDEO, duration_seconds: 60 })).toMatchObject({ duration: 15 });
    // Wan makes one length, at no more than 720p, whatever is asked.
    expect(sessionRequest("storyboard/fal-wan-22-5b-t2v", { ...picture, kind: "video", app: "storyboard/fal-wan-22-5b-t2v", aspect: "9:16", duration_seconds: 10, resolution: "1080p" })).toEqual({ model_id: "fal-ai/wan/v2.2-5b/text-to-video", prompt: picture.prompt, aspect_ratio: "9:16", resolution: "720p", num_frames: 81, frames_per_second: 16, num_interpolated_frames: 1 });
  });

  it("is nothing for an app this instance hasn't confirmed", () => {
    expect(sessionRequest("storyboard/fal-kling-o3-t2v", picture)).toBeNull();
  });
});

describe("how an app is spoken to", () => {
  it("is a session for a confirmed session app, whose runners declare nothing", () => {
    expect(knownProfile(APP, [{ metadata: null }])).toMatchObject({ app: APP, model: "fal-ai/flux/schnell", profile: { id: "session.image.v1", kind: "image", path: "", session: true } });
    expect(knownProfile(VIDEO, [])).toMatchObject({ profile: { id: "session.video.v1", kind: "video" } });
  });

  it("is still unknown for any other app that declares nothing", () => {
    expect(knownProfile("storyboard/fal-flux-dev", [{ metadata: null }])).toBeNull();
    expect(knownProfile("text-to-image", [])).toBeNull();
  });
});

describe("an address a runner gave", () => {
  it("is called only when it is https on a named host", () => {
    expect(callable("https://abc.orch.example/x")?.host).toBe("abc.orch.example");
    for (const bad of ["http://abc.orch.example", "https://10.0.0.5", "https://169.254.169.254/latest", "https://[::1]/", "https://localhost", "https://db.internal", "https://engine", "https://user:pass@abc.orch.example", "file:///etc/passwd", "", 7, null]) {
      expect(callable(bad)).toBeNull();
    }
  });
});

describe("asking a session", () => {
  const body = { model_id: "fal-ai/flux/schnell", prompt: "x" };

  it("sends the request and says it is being made", async () => {
    const { calls } = session();
    expect(await askSession(opened(), body, "image")).toEqual({ state: "making" });
    expect(calls.slice(1)).toEqual([{ call: "POST abc.orch.example/generate", body }]);
  });

  it("copies the file and closes the session once it is made", async () => {
    const { called } = session({ state: "completed" });
    const step = await askSession(opened(), body, "image");
    expect(step).toMatchObject({ state: "made", file: { contentType: "image/jpeg" } });
    expect(step.state === "made" ? [...step.file.bytes] : []).toEqual([...JPEG]);
    expect(called()).toEqual(["POST abc.orch.example/heartbeat", "POST abc.orch.example/generate", "GET abc.orch.example/result", "GET cdn.example/files/a.jpg", "POST api.orch.example/apps/r-1/session/session_1/stop"]);
  });

  it("keeps the session alive on every ask, and goes on when that call is lost", async () => {
    const fake = session({ state: "running" });
    fake.state.override = (call) => (call.endsWith("/heartbeat") ? "lost" : null);
    expect(await askSession(opened(), body, "image")).toEqual({ state: "making" });
    expect(fake.called()).toEqual(["POST abc.orch.example/heartbeat", "POST abc.orch.example/generate"]);
  });

  it("names a video by what it is", async () => {
    session({ state: "completed", file: MP4 });
    expect(await askSession(opened(), body, "video")).toMatchObject({ state: "made", file: { contentType: "video/mp4" } });
  });

  it("refuses a file that isn't what was asked for, and closes the session", async () => {
    const { called } = session({ state: "completed", file: new TextEncoder().encode("<svg onload=alert(1)>") });
    await expect(askSession(opened(), body, "image")).rejects.toBeInstanceOf(UnreadableAnswer);
    expect(called().at(-1)).toContain("/stop");
  });

  it("ends with nothing when the session refuses, has closed, or says a state nobody knows", async () => {
    for (const refusal of [{ status: 400, body: "model_id does not match the reserved offering" }, { status: 409, body: "session already has different generation parameters" }, { status: 404, body: { error: "proxy not found" } }, { status: 202, body: { state: "errored" } }]) {
      const fake = session();
      fake.state.override = (call) => (call.endsWith("/generate") ? refusal : null);
      expect(await askSession(opened(), body, "image")).toEqual({ state: "failed" });
      expect(fake.called().at(-1)).toContain("/stop");
    }
  });

  it("ends with nothing when the job's answer names no address this server may call", async () => {
    const { calls } = session();
    for (const bad of [opened({ app_url: "http://10.0.0.5" }), opened({}), new TextEncoder().encode("not json")]) expect(await askSession(bad, body, "image")).toEqual({ state: "failed" });
    expect(calls).toEqual([]);
  });

  it("throws when an address doesn't answer, so it is asked again, and leaves the session open", async () => {
    for (const down of ["POST abc.orch.example/generate", "GET abc.orch.example/result", "GET cdn.example/files/a.jpg"]) {
      const fake = session({ state: "completed" });
      fake.state.override = (call) => (call === down ? "lost" : null);
      await expect(askSession(opened(), body, "image")).rejects.toBeInstanceOf(TypeError);
      expect(fake.called().some((call) => call.endsWith("/stop"))).toBe(false);
    }
    const fake = session({ state: "completed" });
    fake.state.override = (call) => (call === "GET cdn.example/files/a.jpg" ? { status: 503 } : null);
    await expect(askSession(opened(), body, "image")).rejects.not.toBeInstanceOf(UnreadableAnswer);
  });
});

describe("following a generation that runs in a session", () => {
  const JOB = { id: "job-1", state: "succeeded", attempts: [{ payment_sent: true }], failure: null, result: { storage: "stored", expires_at: null }, created_at: "", started_at: "2026-12-03T12:00:01.000Z", completed_at: "2026-12-03T12:00:02.000Z" };

  async function following(start: { state: string }) {
    const fake = session(start);
    const inner = fake.state.override;
    fake.state.override = (call) => {
      if (call === "GET engine.example/v1/jobs/job-1") return { status: 200, body: JOB };
      if (call === "GET engine.example/v1/jobs/job-1/result") return { status: 200, body: OPENED };
      return inner?.(call) ?? null;
    };
    const store = memoryGenerations();
    const storage = memoryStorage();
    const clock = { at: Date.parse("2026-12-03T12:00:03Z") };
    const record: GenerationRecord = { id: "gen_1", api_key_id: null, user_id: "usr_1", workspace_id: null, app: APP, job_id: "job-1", submission: { app: APP, path: "", method: "POST", mode: "async", payload: {}, timeout_s: 60, max_attempts: 2, operation_ref: "gen_1" }, profile: "session.image.v1", request: picture, inputs: [], state: "queued", failure_code: null, paid: false, media_id: null, result_expires_at: null, checked_at: null, collecting_until: null, created_at: "2026-12-03T12:00:00.000Z", started_at: null, ended_at: null, settle_at: null, given_back_at: null };
    await store.insert(record, 4);
    const { follow } = createFollower({ engine: { url: "https://engine.example", token: "lpk_adam" }, store, media: createMediaStore({ records: memoryUploadRecords(), storage }), now: () => clock.at });
    const again = async (afterMs = 2000) => {
      clock.at += afterMs;
      return follow((await store.get("gen_1")) as GenerationRecord);
    };
    return { ...fake, again, storage };
  }

  it("sends the request, waits while it is made, then keeps the file", async () => {
    const { state, again, called } = await following({ state: "reserved" });
    expect(await again()).toMatchObject({ state: "running", media_id: null, collecting_until: null });
    state.state = "running";
    expect(await again()).toMatchObject({ state: "running" });
    state.state = "completed";
    const done = await again();
    expect(done).toMatchObject({ state: "succeeded", paid: true, failure_code: null, ended_at: "2026-12-03T12:00:09.000Z" });
    expect(done.media_id).toMatch(/^med_/);
    expect(called().filter((call) => call.endsWith("/generate"))).toHaveLength(3);
    expect(called().at(-1)).toContain("/stop");
  });

  it("fails as paid for when the session refuses the request", async () => {
    const fake = await following({ state: "reserved" });
    const inner = fake.state.override;
    fake.state.override = (call) => (call.endsWith("/generate") ? { status: 400, body: "no" } : (inner?.(call) ?? null));
    expect(await fake.again()).toMatchObject({ state: "failed", failure_code: "failed", paid: true });
  });

  it("stops waiting on a session that never makes anything", async () => {
    const { again } = await following({ state: "reserved" });
    expect(await again()).toMatchObject({ state: "running" });
    expect(await again(31 * 60_000)).toMatchObject({ state: "failed", failure_code: "outcome_unknown", paid: true });
  });

  it("loses the result when the file isn't what was asked for", async () => {
    const fake = await following({ state: "completed" });
    fake.state.file = new TextEncoder().encode("<html>");
    expect(await fake.again()).toMatchObject({ state: "failed", failure_code: "result_lost", paid: true });
  });
});
