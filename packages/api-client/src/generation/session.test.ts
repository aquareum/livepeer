import { memoryStorage } from "@livepeer/storage/memory";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createMediaStore, memoryGenerations, memoryUploadRecords } from "../index";
import type { GenerationRequest } from "../types";
import { createFollower } from "./follow";
import { UnreadableAnswer } from "./profiles";
import { askSession, callable, knownProfile, sessionOpening, sessionRequest, sessionSettings } from "./session";
import type { GenerationRecord } from "./store";

const APP = "storyboard/fal-flux-schnell";
const VIDEO = "storyboard/fal-grok-imagine-lite-t2v";
const picture: GenerationRequest = { kind: "image", app: APP, prompt: "A lighthouse at dusk", aspect: "16:9", duration_seconds: null, resolution: null };
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
const MP4 = Uint8Array.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 1, 2, 3, 4]);

type Answer = { status: number; body?: unknown; bytes?: Uint8Array } | "lost";
const ENGINE = { url: "https://engine.example", token: "lpk_adam" };
const APP_AT = "engine.example/v1/sessions/job-1/app";
const CLOSE = "POST engine.example/v1/sessions/job-1/close";

/** The engine holding one session open, the app behind it, and the host its file is on. */
function session(start: { state: string; file?: Uint8Array } = { state: "reserved" }) {
  const state = { ...start, file: start.file ?? JPEG, override: null as ((call: string) => Answer | null) | null };
  const calls: Array<{ call: string; body: unknown; headers: Headers }> = [];
  vi.stubGlobal("fetch", vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const call = `${init?.method ?? "GET"} ${url.host}${url.pathname}`;
    calls.push({ call, body: init?.body ? JSON.parse(String(init.body)) : null, headers: new Headers(init?.headers) });
    const forced = state.override?.(call) ?? null;
    if (forced === "lost") throw new TypeError("fetch failed");
    const answer: Answer = forced ?? (() => {
      if (call === `POST ${APP_AT}/heartbeat`) return { status: 200, body: { state: state.state } };
      if (call === `POST ${APP_AT}/generate`) {
        if (state.state === "reserved") state.state = "submitting";
        return { status: 202, body: { session_id: "s", state: state.state } };
      }
      if (call === `GET ${APP_AT}/result`) return state.state === "completed" ? { status: 200, body: { url: "https://cdn.example/files/a.jpg", model_id: "m" } } : { status: 202, body: { state: state.state } };
      if (call === "GET cdn.example/files/a.jpg") return { status: 200, bytes: state.file };
      if (call === CLOSE) return { status: 200, body: { id: "job-1", state: "closed" } };
      return { status: 404, body: { code: "not_found" } };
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
    // MiniMax names its own size, and its own default would cost more than was paid. It makes nothing under 5 seconds.
    const H3 = "storyboard/fal-minimax-h3-t2v";
    const h3 = { model_id: "minimax/h3/text-to-video", prompt: picture.prompt, aspect_ratio: "9:16", resolution: "768P" };
    expect(sessionRequest(H3, { ...picture, kind: "video", app: H3, aspect: "9:16" })).toEqual({ ...h3, duration: 5 });
    expect(sessionRequest(H3, { ...picture, kind: "video", app: H3, aspect: "9:16", duration_seconds: 3, resolution: "720p" })).toEqual({ ...h3, duration: 5 });
    expect(sessionRequest(H3, { ...picture, kind: "video", app: H3, aspect: "9:16", duration_seconds: 8 })).toEqual({ ...h3, duration: 8 });
  });

  it("names the picture it was handed, and asks for no shape, since the picture has one", () => {
    const url = "https://files.example/a.jpg?signed=1";
    expect(sessionRequest("storyboard/fal-kontext-edit", { ...picture, app: "storyboard/fal-kontext-edit", source: "med_1" }, [{ role: "source", url }])).toEqual({ model_id: "fal-ai/flux-pro/kontext", prompt: picture.prompt, image_url: url, num_images: 1 });
    expect(sessionRequest("storyboard/fal-grok-imagine-lite-i2v", { ...picture, kind: "video", app: "storyboard/fal-grok-imagine-lite-i2v", first_frame: "med_1", duration_seconds: 5, resolution: "720p" }, [{ role: "first_frame", url }])).toEqual({ model_id: "xai/grok-imagine-video/v1.5/lite/image-to-video", prompt: picture.prompt, image_url: url, duration: 5, resolution: "720p" });
  });

  it("names the size of every model whose own default costs more than was paid for", () => {
    const shot = (app: string, change: Partial<GenerationRequest> = {}) => sessionRequest(app, { ...picture, kind: "video", app, ...change }, [{ role: "first_frame", url: "https://files.example/a.jpg" }, { role: "last_frame", url: "https://files.example/b.jpg" }]);
    const words = { prompt: picture.prompt, aspect_ratio: "16:9" };
    const KLING = "storyboard/fal-kling-45-t2v";
    expect(shot(KLING)).toEqual({ model_id: "kling/v4.5-preview/text-to-video", ...words, duration: 5, resolution: "480p" });
    // It has nothing between 480 and 1080 lines, and what was asked for is never made smaller.
    expect(shot(KLING, { resolution: "720p", duration_seconds: 1 })).toMatchObject({ duration: 3, resolution: "1080p" });
    expect(shot("storyboard/fal-pixverse-v7-t2v")).toEqual({ model_id: "pixverse/v7/text-to-video", ...words, duration: 5, resolution: "480p" });
    expect(shot("storyboard/fal-pixverse-transition", { duration_seconds: 2 })).toEqual({ model_id: "fal-ai/pixverse/c1/transition", ...words, first_image_url: "https://files.example/a.jpg", end_image_url: "https://files.example/b.jpg", duration: 2, resolution: "540p" });
  });

  it("asks Kling, Muse Video 2 and HappyWan for a shot from words or from a picture, always naming its size", () => {
    const shot = (app: string, change: Partial<GenerationRequest> = {}) => sessionRequest(app, { ...picture, kind: "video", app, ...change }, [{ role: "first_frame", url: "https://files.example/a.jpg" }]);
    const { prompt } = picture;
    expect(shot("storyboard/fal-muse-video-2-t2v", { duration_seconds: 7 })).toEqual({ model_id: "meta/muse-video-2/text-to-video", prompt, aspect_ratio: "16:9", duration: 7, resolution: "720p" });
    // Seven seconds is the least that is sold, so it is the least that is made.
    expect(shot("storyboard/fal-muse-video-2-t2v")).toMatchObject({ duration: 7 });
    expect(sessionSettings("storyboard/fal-muse-video-2-t2v").seconds[0]).toBe(7);
    expect(shot("storyboard/fal-happywan-t2v", { resolution: "720p" })).toEqual({ model_id: "alibaba/happy-wan/text-to-video", prompt, aspect_ratio: "16:9", duration: 5, resolution: "720p" });
    // From a picture no shape is sent: the shot has the picture's.
    expect(shot("storyboard/fal-kling-45-i2v", { resolution: "1080p" })).toEqual({ model_id: "kling/v4.5-preview/image-to-video", prompt, start_image_url: "https://files.example/a.jpg", duration: 5, resolution: "1080p" });
    expect(shot("storyboard/fal-muse-video-2-i2v", { duration_seconds: 10 })).toEqual({ model_id: "meta/muse-video-2/image-to-video", prompt, image_url: "https://files.example/a.jpg", duration: 10, resolution: "720p" });
    expect(shot("storyboard/fal-happywan-i2v")).toEqual({ model_id: "alibaba/happy-wan/image-to-video", prompt, start_image_url: "https://files.example/a.jpg", duration: 5, resolution: "480p" });
    expect(sessionSettings("storyboard/fal-kling-45-i2v")).toMatchObject({ resolutions: ["480p", "1080p"], aspects: [] });
  });

  it("asks Veo for a length it makes, and Seedance for its length in words", () => {
    const shot = (app: string, change: Partial<GenerationRequest> = {}) => sessionRequest(app, { ...picture, kind: "video", app, ...change });
    const VEO = "storyboard/fal-veo-t2v";
    expect(shot(VEO, { duration_seconds: 4 })).toEqual({ model_id: "fal-ai/veo3.1/fast", prompt: picture.prompt, aspect_ratio: "16:9", duration: "4s", resolution: "720p" });
    expect(shot(VEO, { duration_seconds: 5 })).toMatchObject({ duration: "6s" });
    expect(shot(VEO, { duration_seconds: 15, resolution: "1080p" })).toMatchObject({ duration: "8s", resolution: "1080p" });
    expect(sessionSettings(VEO)).toEqual({ seconds: [4, 6, 8], resolutions: ["720p", "1080p"], aspects: ["16:9", "9:16"] });
    expect(shot("storyboard/fal-seedance-26-t2v", { duration_seconds: 7 })).toEqual({ model_id: "bytedance/seedance-2.6/text-to-video", prompt: picture.prompt, aspect_ratio: "16:9", duration: "7", resolution: "720p" });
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
  const ask = (kind: "image" | "video" = "image", generationId = "gen_1") => askSession({ engine: ENGINE, sessionId: "job-1", generationId, body, kind });

  it("sends the request through the engine, as the person, and says it is being made", async () => {
    const { calls } = session();
    expect(await ask()).toEqual({ state: "making" });
    expect(calls.at(-1)).toMatchObject({ call: `POST ${APP_AT}/generate`, body });
    expect(calls.map(({ headers }) => headers.get("authorization"))).toEqual(["Bearer lpk_adam", "Bearer lpk_adam"]);
  });

  it("names the runner's job the same way on every request, and differently for another generation", async () => {
    const { calls } = session({ state: "completed" });
    await ask();
    await ask();
    const toApp = calls.filter(({ call }) => call.includes(APP_AT)).map(({ headers }) => headers.get("app-job-id"));
    expect(new Set(toApp).size).toBe(1);
    expect(toApp[0]).toMatch(/^[0-9a-f]{64}$/);
    await ask("image", "gen_2");
    expect(calls.at(-2)?.headers.get("app-job-id")).not.toBe(toApp[0]);
  });

  it("copies the file once it is made, without the person's key", async () => {
    const { called, calls } = session({ state: "completed" });
    const step = await ask();
    expect(step).toMatchObject({ state: "made", file: { contentType: "image/jpeg" } });
    expect(step.state === "made" ? [...step.file.bytes] : []).toEqual([...JPEG]);
    expect(called()).toEqual([`POST ${APP_AT}/heartbeat`, `POST ${APP_AT}/generate`, `GET ${APP_AT}/result`, "GET cdn.example/files/a.jpg"]);
    expect(calls.at(-1)?.headers.get("authorization")).toBeNull();
  });

  it("goes on when a heartbeat is lost", async () => {
    const fake = session({ state: "running" });
    fake.state.override = (call) => (call.endsWith("/heartbeat") ? "lost" : null);
    expect(await ask()).toEqual({ state: "making" });
    expect(fake.called()).toEqual([`POST ${APP_AT}/heartbeat`, `POST ${APP_AT}/generate`]);
  });

  it("names a video by what it is", async () => {
    session({ state: "completed", file: MP4 });
    expect(await ask("video")).toMatchObject({ state: "made", file: { contentType: "video/mp4" } });
  });

  it("refuses a file that isn't what was asked for, or is where this server may not go", async () => {
    session({ state: "completed", file: new TextEncoder().encode("<svg onload=alert(1)>") });
    await expect(ask()).rejects.toBeInstanceOf(UnreadableAnswer);
    const fake = session({ state: "completed" });
    fake.state.override = (call) => (call.endsWith("/result") ? { status: 200, body: { url: "http://10.0.0.5/a.jpg" } } : null);
    await expect(ask()).rejects.toBeInstanceOf(UnreadableAnswer);
  });

  it("ends with nothing when the session refuses, has closed, or says a state nobody knows", async () => {
    for (const refusal of [{ status: 400, body: "model_id does not match the reserved offering" }, { status: 409, body: "other parameters" }, { status: 410, body: "lease expired" }, { status: 413, body: "costs more" }, { status: 404, body: { code: "not_found" } }, { status: 202, body: { state: "failed" } }]) {
      const fake = session();
      fake.state.override = (call) => (call.endsWith("/generate") ? refusal : null);
      expect(await ask()).toEqual({ state: "failed" });
    }
    const fake = session({ state: "completed" });
    fake.state.override = (call) => (call.endsWith("/result") ? { status: 422, body: { error: "refused" } } : null);
    expect(await ask()).toEqual({ state: "failed" });
  });

  it("throws when nobody answers, so it is asked again", async () => {
    for (const down of [`POST ${APP_AT}/generate`, `GET ${APP_AT}/result`, "GET cdn.example/files/a.jpg"]) {
      for (const answer of ["lost", { status: 502, body: { code: "session_app_unavailable" } }] as const) {
        const fake = session({ state: "completed" });
        fake.state.override = (call) => (call === down ? answer : null);
        await expect(ask()).rejects.not.toBeInstanceOf(UnreadableAnswer);
      }
    }
  });
});

describe("following a generation that runs in a session", () => {
  const JOB = { id: "job-1", state: "running", attempts: [{ payment_sent: true }], failure: null as object | null, result: null, created_at: "", started_at: null, completed_at: null };

  async function following(start: { state: string; file?: Uint8Array }) {
    const fake = session(start);
    const engine = { job: { ...JOB }, session: "open", app: null as ((call: string) => Answer | null) | null };
    fake.state.override = (call) => {
      if (call === "GET engine.example/v1/jobs/job-1") return { status: 200, body: engine.job };
      if (call === "GET engine.example/v1/sessions/job-1") return { status: 200, body: { id: "job-1", state: engine.session } };
      if (call === "POST engine.example/v1/sessions") return { status: 200, body: { id: "job-1", state: engine.session } };
      return engine.app?.(call) ?? null;
    };
    const store = memoryGenerations();
    const clock = { at: Date.parse("2026-12-25T12:00:03Z") };
    const record: GenerationRecord = { id: "gen_1", api_key_id: null, user_id: "usr_1", workspace_id: null, app: APP, job_id: "job-1", submission: sessionOpening(`${APP}--8mp`, "gen_1"), profile: "session.image.v1", request: picture, inputs: [], handed: null, state: "queued", failure_code: null, paid: false, media_id: null, result_expires_at: null, checked_at: null, collecting_until: null, created_at: "2026-12-25T12:00:00.000Z", started_at: null, ended_at: null, settle_at: null, given_back_at: null, notice_at: null, notice_failures: 0, held_at: null, sent_at: null };
    await store.insert(record, 4);
    const { follow } = createFollower({ engine: ENGINE, store, media: createMediaStore({ records: memoryUploadRecords(), storage: memoryStorage() }), now: () => clock.at });
    const again = async (afterMs = 2000) => {
      clock.at += afterMs;
      return follow((await store.get("gen_1")) as GenerationRecord);
    };
    return { ...fake, again, engine, store, clock };
  }

  it("sends the request, waits while it is made, then keeps the file and closes the session", async () => {
    const { state, again, called } = await following({ state: "reserved" });
    expect(await again()).toMatchObject({ state: "running", media_id: null, collecting_until: null, started_at: "2026-12-25T12:00:05.000Z" });
    state.state = "running";
    expect(await again()).toMatchObject({ state: "running" });
    expect(called()).not.toContain(CLOSE);
    state.state = "completed";
    const done = await again();
    expect(done).toMatchObject({ state: "succeeded", paid: true, failure_code: null, ended_at: "2026-12-25T12:00:09.000Z" });
    expect(done.media_id).toMatch(/^med_/);
    expect(called().at(-1)).toBe(CLOSE);
  });

  it("asks nothing of a session that is still opening", async () => {
    const { again, engine, called } = await following({ state: "reserved" });
    engine.session = "opening";
    expect(await again()).toMatchObject({ state: "queued", collecting_until: null });
    expect(called().some((call) => call.includes("/app/"))).toBe(false);
  });

  it("fails as paid for when the session refuses the request, and closes it", async () => {
    const { again, engine, called } = await following({ state: "reserved" });
    engine.app = (call) => (call.endsWith("/generate") ? { status: 400, body: "no" } : null);
    expect(await again()).toMatchObject({ state: "failed", failure_code: "failed", paid: true, settle_at: expect.any(String) });
    expect(called().at(-1)).toBe(CLOSE);
  });

  it("fails when the session ended with nothing kept, but not while someone is still copying what it made", async () => {
    const { again, engine, store, clock } = await following({ state: "completed" });
    engine.job.state = "succeeded";
    await store.claim("gen_1", new Date(clock.at), new Date(clock.at + 90_000));
    expect(await again()).toMatchObject({ state: "queued", failure_code: null });
    expect(await again(120_000)).toMatchObject({ state: "failed", failure_code: "failed", paid: true });
  });

  it("says why a session never opened, and that nothing was paid", async () => {
    const { again, engine } = await following({ state: "reserved" });
    Object.assign(engine.job, { state: "failed", attempts: [], failure: { kind: "no_capacity", message: "" } });
    expect(await again()).toMatchObject({ state: "failed", failure_code: "no_capacity", paid: false, settle_at: null });
  });

  it("keeps the session open when nobody answered, and asks again", async () => {
    const { again, engine, called } = await following({ state: "completed" });
    engine.app = (call) => (call.startsWith("GET cdn") ? "lost" : null);
    expect(await again()).toMatchObject({ state: "running", collecting_until: null });
    expect(called()).not.toContain(CLOSE);
    engine.app = null;
    expect(await again()).toMatchObject({ state: "succeeded" });
  });

  it("loses the result when the file isn't what was asked for", async () => {
    const { again, called } = await following({ state: "completed", file: new TextEncoder().encode("<html>") });
    expect(await again()).toMatchObject({ state: "failed", failure_code: "result_lost", paid: true });
    expect(called().at(-1)).toBe(CLOSE);
  });
});

describe("what a session's model keeps to", () => {
  it("is read from what it would be asked", () => {
    expect(sessionSettings(VIDEO)).toEqual({ seconds: Array.from({ length: 15 }, (_, index) => index + 1), resolutions: ["720p", "1080p"], aspects: ["16:9", "9:16", "1:1"] });
    expect(sessionSettings("storyboard/fal-ray-32-t2v")).toMatchObject({ seconds: [5], resolutions: ["720p", "1080p"] });
    // One length it doesn't name, and one resolution.
    expect(sessionSettings("storyboard/fal-wan-22-5b-t2v")).toMatchObject({ seconds: [5], resolutions: ["720p"] });
    expect(sessionSettings(APP)).toEqual({ seconds: [], resolutions: [], aspects: ["16:9", "9:16", "1:1"] });
    // What works from a picture keeps the picture's shape.
    expect(sessionSettings("storyboard/fal-kontext-edit").aspects).toEqual([]);
    expect(sessionSettings("storyboard/fal-grok-imagine-lite-i2v").aspects).toEqual([]);
  });
});

describe("changing a video", () => {
  const video = "https://files.example/clip.mp4?signed=1";
  const [ada, sam] = ["https://files.example/ada.jpg", "https://files.example/sam.jpg"];
  const change = (app: string, more: Partial<GenerationRequest> = {}) => ({ ...picture, kind: "video" as const, app, prompt: "Make it winter", source: "med_1", resolution: "480p" as const, ...more });

  it("hands HappyWan the video, and a picture only when there is one", () => {
    const EDIT = "storyboard/fal-happywan-edit";
    const asked = { model_id: "alibaba/happy-wan/edit-video", prompt: "Make it winter", video_url: video, resolution: "480p" };
    expect(sessionRequest(EDIT, change(EDIT), [{ role: "source", url: video }])).toEqual(asked);
    expect(sessionRequest(EDIT, change(EDIT, { resolution: "1080p" }), [{ role: "source", url: video }, { role: "reference", url: ada as string }])).toEqual({ ...asked, resolution: "1080p", reference_image_urls: [ada] });
    // Its length is the video's, so there is none to choose.
    expect(sessionSettings(EDIT)).toEqual({ seconds: [], resolutions: ["480p", "720p", "1080p"], aspects: [] });
  });

  it("hands Recast its people in order, under its own names for sizes, with words only when there are some", () => {
    const RECAST = "storyboard/fal-h3-max-recast";
    const handed = [{ role: "source" as const, url: video }, { role: "reference" as const, url: ada as string }, { role: "reference" as const, url: sam as string }];
    const asked = { model_id: "minimax/h3-max/recast", video_url: video, reference_image_urls: [ada, sam], resolution: "768P" };
    expect(sessionRequest(RECAST, change(RECAST, { prompt: " ", resolution: "720p" }), handed)).toEqual(asked);
    expect(sessionRequest(RECAST, change(RECAST, { prompt: "Ada on the left", resolution: "1080p" }), handed)).toEqual({ ...asked, prompt: "Ada on the left", resolution: "1080P" });
  });
});
