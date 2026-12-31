import { SESSION_APPS, clipRulesFor, isSessionApp, resolutionsFor, shapesFor, type SessionApp } from "@livepeer/config/session-apps";

import { callSession, type AsyncJobBody, type EngineConfig, type SessionBody } from "../live/engine";
import type { GenerationInputRole, GenerationRequest, MediaKind } from "../types";
import { UnreadableAnswer, WIRE_PROFILES, appProfile, type AppProfile, type MadeFile, type WireProfile } from "./profiles";

/**
 * Asking a model that an orchestrator serves only as a session (docs/generation.md, section 17). The engine
 * opens the session, pays for it and passes requests on to it. This file is what those requests are.
 */

/** A picture or video a model is given: what it is for, and the address its host reads it from. */
export interface HandedInput {
  role: GenerationInputRole;
  url: string;
}

/** How one session app is asked: the model its runners serve, and a request as that model's own input. */
interface SessionModel {
  /** The model's id on its host, which the runner checks against the session. */
  model: string;
  input(request: GenerationRequest, handed: Handed): Record<string, unknown>;
}

/** The addresses a model is given in a role, first to last. */
type Handed = (role: GenerationInputRole) => string[];

const FLUX_SIZE: Record<GenerationRequest["aspect"], string> = { "1:1": "square_hd", "16:9": "landscape_16_9", "9:16": "portrait_16_9" };

/** What every Grok Imagine model takes: a length in whole seconds, from 1 to 15. */
const grokShot = (request: GenerationRequest): Record<string, unknown> => ({
  prompt: request.prompt,
  ...(request.duration_seconds ? { duration: Math.min(15, Math.max(1, Math.round(request.duration_seconds))) } : {}),
  ...(request.resolution ? { resolution: request.resolution } : {}),
});

const grokInput = (request: GenerationRequest): Record<string, unknown> => ({ ...grokShot(request), aspect_ratio: request.aspect });

/** A length in whole seconds, 5 when none is asked for, within what a model makes. */
const secondsWithin = (request: GenerationRequest, shortest: number): number => Math.min(15, Math.max(shortest, Math.round(request.duration_seconds ?? 5)));

/** What Kling 4.5 takes. It makes 480 or 1080 lines and nothing between. */
const klingShot = (request: GenerationRequest): Record<string, unknown> => ({ prompt: request.prompt, duration: secondsWithin(request, 3), resolution: request.resolution === null || request.resolution === "480p" ? "480p" : "1080p" });

/** What Muse Video 2 takes. It has one size. Its host makes 4 seconds, but the network sells it from 7, so nothing shorter is paid for and not made. */
const museShot = (request: GenerationRequest): Record<string, unknown> => ({ prompt: request.prompt, duration: secondsWithin(request, 7), resolution: "720p" });

/** What HappyWan takes. Left to itself it makes 1080 lines, so the size that was paid for is always named. */
const happyWanShot = (request: GenerationRequest): Record<string, unknown> => ({ prompt: request.prompt, duration: secondsWithin(request, 2), resolution: request.resolution ?? "480p" });

/** Each confirmed inside a paid session, with the input its host publishes for it. */
export const SESSION_MODELS: Readonly<Record<SessionApp, SessionModel>> = {
  "storyboard/fal-flux-schnell": {
    model: "fal-ai/flux/schnell",
    input: (request) => ({ prompt: request.prompt, image_size: FLUX_SIZE[request.aspect], num_images: 1 }),
  },
  "storyboard/fal-grok-imagine-video-t2v": { model: "xai/grok-imagine-video/v1.5/text-to-video", input: grokInput },
  "storyboard/fal-grok-imagine-lite-t2v": { model: "xai/grok-imagine-video/v1.5/lite/text-to-video", input: grokInput },
  "storyboard/fal-ray-32-t2v": {
    model: "luma/agent/ray/v3.2/text-to-video",
    // Its lengths are 5 and 10 seconds. Five took 56 seconds of a session's 70, so ten is never asked for.
    input: (request) => ({ prompt: request.prompt, aspect_ratio: request.aspect, duration: "5s", ...(request.resolution ? { resolution: request.resolution } : {}) }),
  },
  "storyboard/fal-wan-22-5b-t2v": {
    model: "fal-ai/wan/v2.2-5b/text-to-video",
    // One length and at most 720p. 81 frames made at 16 a second, with one drawn between each pair, play for
    // 5 seconds at 32. Its default 81 frames at 24 a second came back 19 seconds after it was asked, as 3 seconds.
    input: (request) => ({ prompt: request.prompt, aspect_ratio: request.aspect, resolution: "720p", num_frames: 81, frames_per_second: 16, num_interpolated_frames: 1 }),
  },
  "storyboard/fal-minimax-h3-t2v": {
    model: "minimax/h3/text-to-video",
    // It makes 768 or 2K lines and nothing under 5 seconds. Left to itself it makes 2K, which costs more than
    // the size that was paid for, so 768 is always named.
    input: (request) => ({ prompt: request.prompt, aspect_ratio: request.aspect, duration: secondsWithin(request, 5), resolution: "768P" }),
  },
  // Each of these is told its size. With none named, the smallest size was paid for, so that is what is asked for.
  "storyboard/fal-kling-45-t2v": {
    model: "kling/v4.5-preview/text-to-video",
    input: (request) => ({ ...klingShot(request), aspect_ratio: request.aspect }),
  },
  "storyboard/fal-pixverse-v7-t2v": {
    model: "pixverse/v7/text-to-video",
    input: (request) => ({ prompt: request.prompt, aspect_ratio: request.aspect, duration: secondsWithin(request, 3), resolution: request.resolution ?? "480p" }),
  },
  "storyboard/fal-veo-t2v": {
    model: "fal-ai/veo3.1/fast",
    // It makes 4, 6 or 8 seconds. A length between two was paid for as the longer.
    input: (request) => ({ prompt: request.prompt, aspect_ratio: request.aspect, duration: `${[4, 6].find((seconds) => seconds >= (request.duration_seconds ?? 4)) ?? 8}s`, resolution: request.resolution ?? "720p" }),
  },
  "storyboard/fal-seedance-26-t2v": {
    model: "bytedance/seedance-2.6/text-to-video",
    // Its length is written as words are.
    input: (request) => ({ prompt: request.prompt, aspect_ratio: request.aspect, duration: String(Math.max(4, Math.round(request.duration_seconds ?? 4))), resolution: "720p" }),
  },
  "storyboard/fal-kontext-edit": {
    model: "fal-ai/flux-pro/kontext",
    // No shape is asked for: what is changed keeps its own.
    input: (request, handed) => ({ prompt: request.prompt, image_url: handed("source")[0], num_images: 1 }),
  },
  "storyboard/fal-grok-imagine-lite-i2v": {
    model: "xai/grok-imagine-video/v1.5/lite/image-to-video",
    // It takes no shape either: the shot has its first frame's.
    input: (request, handed) => ({ ...grokShot(request), image_url: handed("first_frame")[0] }),
  },
  "storyboard/fal-muse-video-2-t2v": { model: "meta/muse-video-2/text-to-video", input: (request) => ({ ...museShot(request), aspect_ratio: request.aspect }) },
  "storyboard/fal-happywan-t2v": { model: "alibaba/happy-wan/text-to-video", input: (request) => ({ ...happyWanShot(request), aspect_ratio: request.aspect }) },
  // Left without a shape, each keeps the picture's.
  "storyboard/fal-kling-45-i2v": { model: "kling/v4.5-preview/image-to-video", input: (request, handed) => ({ ...klingShot(request), start_image_url: handed("first_frame")[0] }) },
  "storyboard/fal-muse-video-2-i2v": { model: "meta/muse-video-2/image-to-video", input: (request, handed) => ({ ...museShot(request), image_url: handed("first_frame")[0] }) },
  "storyboard/fal-happywan-i2v": { model: "alibaba/happy-wan/image-to-video", input: (request, handed) => ({ ...happyWanShot(request), start_image_url: handed("first_frame")[0] }) },
  // No length or shape is asked of these two: what they make has its video's own. Their fields are as the network's
  // catalogue lists them (31 December 2026).
  "storyboard/fal-happywan-edit": {
    model: "alibaba/happy-wan/edit-video",
    input: (request, handed) => ({ prompt: request.prompt, video_url: handed("source")[0], ...(handed("reference").length > 0 ? { reference_image_urls: handed("reference") } : {}), resolution: request.resolution ?? "480p" }),
  },
  "storyboard/fal-h3-max-recast": {
    model: "minimax/h3-max/recast",
    // Words are optional: with none, the people in the photos replace those in the video from left to right.
    input: (request, handed) => ({ ...(request.prompt.trim() ? { prompt: request.prompt } : {}), video_url: handed("source")[0], reference_image_urls: handed("reference"), resolution: request.resolution === "1080p" ? "1080P" : "768P" }),
  },
  "storyboard/fal-pixverse-transition": {
    model: "fal-ai/pixverse/c1/transition",
    input: (request, handed) => ({ prompt: request.prompt, first_image_url: handed("first_frame")[0], end_image_url: handed("last_frame")[0], aspect_ratio: request.aspect, duration: secondsWithin(request, 1), resolution: request.resolution ?? "540p" }),
  },
};

/** What a model keeps to of what it is asked for. An empty list is a setting it doesn't have. */
export interface ModelSettings {
  /** Lengths, in seconds. */
  seconds: number[];
  resolutions: Array<NonNullable<GenerationRequest["resolution"]>>;
  /** Empty for one that keeps the shape of the picture it is given. */
  aspects: Array<GenerationRequest["aspect"]>;
}

const LONGEST_SECONDS = 15;
/** The length of a model that has only one, and doesn't name it. */
const ONLY_SECONDS = 5;

/** What a session app keeps to, read from what each request to it would really ask its model for. */
export function sessionSettings(app: SessionApp): ModelSettings {
  const video = SESSION_APPS[app].serves.endsWith("-video");
  const asked = (change: Partial<GenerationRequest>) =>
    SESSION_MODELS[app].input({ kind: video ? "video" : "image", app, prompt: "", aspect: "16:9", duration_seconds: ONLY_SECONDS, resolution: "720p", ...change }, () => []);
  const seconds = Array.from({ length: LONGEST_SECONDS }, (_, index) => index + 1).filter((length) => Number.parseInt(String(asked({ duration_seconds: length }).duration), 10) === length);
  const shaped = JSON.stringify(asked({ aspect: "9:16" })) !== JSON.stringify(asked({ aspect: "1:1" }));
  return {
    seconds: !video || clipRulesFor(app) ? [] : seconds.length > 0 ? seconds : [ONLY_SECONDS],
    resolutions: video ? resolutionsFor(app).filter((resolution) => asked({ resolution }).resolution === resolution) : [],
    aspects: shaped ? shapesFor(app, ["16:9", "9:16", "1:1"]) : [],
  };
}

const KIND: Record<(typeof SESSION_APPS)[SessionApp]["serves"], MediaKind> = { "text-to-image": "image", "text-to-video": "video", "image-edit": "image", "image-to-video": "video", "video-to-video": "video" };

/** What is sent to a session to have its model make something. The same body again changes nothing. */
export function sessionRequest(app: string, request: GenerationRequest, handed: ReadonlyArray<HandedInput> = []): Record<string, unknown> | null {
  if (!isSessionApp(app)) return null;
  const { model, input } = SESSION_MODELS[app];
  return { model_id: model, ...input(request, (role) => handed.flatMap((entry) => (entry.role === role ? [entry.url] : []))) };
}

const unread = (): never => {
  throw new UnreadableAnswer("A session's result is read through the session.");
};

/**
 * How long a session may stay open: room for a slow model, and the end of one nobody closed. It is paid for
 * once, so a longer one costs no more, but it holds one of the few sessions the engine allows a person.
 */
export const SESSION_FOR_S = 15 * 60;

/** The library file an address on this instance leads to. */
export const fileAt = (address: string): string | null => /^\/api\/media\/([\w-]+)$/.exec(address)?.[1] ?? null;

/** What opens a session for a generation. The same id again is the same session. */
export const sessionOpening = (app: string, id: string): SessionBody => ({ app, operation_ref: id, max_duration_s: SESSION_FOR_S, idle_timeout_s: 60, keepalive_path: "/status" });

/** Whether a generation was sent as a session, rather than as one job. */
export const opensSession = (submission: AsyncJobBody | SessionBody): submission is SessionBody => "max_duration_s" in submission;

const sessionProfile = (kind: MediaKind): WireProfile => ({
  id: `session.${kind}.v1`,
  kind,
  path: "",
  timeoutSeconds: SESSION_FOR_S,
  session: true,
  payload: () => ({}),
  read: unread,
});

export const SESSION_PROFILES: ReadonlyArray<WireProfile> = [sessionProfile("image"), sessionProfile("video")];

/** The profile and model of a session app this instance knows how to ask. */
export function sessionAppProfile(app: string): { profile: WireProfile; model: string } | null {
  if (!isSessionApp(app)) return null;
  const profile = SESSION_PROFILES.find((entry) => entry.kind === KIND[SESSION_APPS[app].serves]);
  return profile ? { profile, model: SESSION_MODELS[app].model } : null;
}

/** How an app is spoken to: as its runners declare, or failing that as a session app this instance knows. */
export function knownProfile(app: string, runners: ReadonlyArray<{ metadata: string | null }>): AppProfile | null {
  const session = sessionAppProfile(app);
  return appProfile(app, runners) ?? (session ? { app, ...session } : null);
}

/** The profile a generation was sent with, by its id. */
export const profileById = (id: string): WireProfile | undefined => [...WIRE_PROFILES, ...SESSION_PROFILES].find((entry) => entry.id === id);

/** Where a session has got to: still being made, made, or ended with nothing. */
export type SessionStep = { state: "making" } | { state: "made"; file: MadeFile } | { state: "failed" };

/** The most of a made file that is copied. A longer video than the models here make. */
const FILE_MAX_BYTES = 200 * 1024 * 1024;
const COPY_MS = 60_000;
const MAKING = new Set(["reserved", "submitting", "running"]);

const record = (value: unknown): Record<string, unknown> | null => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

/**
 * An address a runner gave, if this server may call it: `https` on a named host. A runner is not trusted to
 * point the instance at its own network.
 */
export function callable(value: unknown): URL | null {
  if (typeof value !== "string") return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const named = host.includes(".") && !/^[\d.]+$/.test(host) && !host.startsWith("[") && !/(^|\.)(localhost|local|internal|lan|home|arpa)$/.test(host);
  return url.protocol === "https:" && named && !url.username && !url.password ? url : null;
}

/** What a file is, from its first bytes. A runner's word for it is not taken. */
function contentTypeOf(bytes: Uint8Array, kind: MediaKind): string | null {
  const starts = (...head: number[]) => head.every((byte, index) => bytes[index] === byte);
  const at4 = String.fromCharCode(...bytes.slice(4, 8));
  if (kind === "image") {
    if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
    if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
    if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
    return null;
  }
  if (kind === "video") {
    if (at4 === "ftyp") return "video/mp4";
    if (starts(0x1a, 0x45, 0xdf, 0xa3)) return "video/webm";
  }
  return null;
}

async function json(response: Response): Promise<Record<string, unknown> | null> {
  try {
    return record(await response.json());
  } catch {
    return null;
  }
}

async function copy(url: URL, kind: MediaKind): Promise<MadeFile> {
  const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(COPY_MS) });
  if (response.status >= 500 || response.status === 408 || response.status === 429) throw new Error(`The made file's host answered ${response.status}.`);
  if (!response.ok || !response.body) throw new UnreadableAnswer("The made file couldn't be read.");
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.byteLength;
    if (size > FILE_MAX_BYTES) throw new UnreadableAnswer("The made file is larger than this instance keeps.");
    parts.push(part);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  const contentType = contentTypeOf(bytes, kind);
  if (!contentType) throw new UnreadableAnswer("The made file isn't what was asked for.");
  return { bytes, contentType };
}

/** Which job an app's runner is being asked about: 32 bytes in hex, the same for every request of a generation. */
async function appJobId(generationId: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(`app-job:${generationId}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export interface SessionAsk {
  /** The engine, as the person whose session it is. */
  engine: EngineConfig;
  sessionId: string;
  generationId: string;
  body: Record<string, unknown>;
  kind: MediaKind;
  /** Told once the model has made a file, before it is copied. */
  beforeCopy?: () => Promise<void>;
}

/** A refusal that asking again won't change, as opposed to a busy app, a lost answer or a key the engine turned away. */
const refuses = (status: number): boolean => status >= 400 && status < 500 && ![401, 403, 408, 429].includes(status);

/**
 * Moves an open session on: sends its request (again, which changes nothing once sent), and when its model has
 * made something copies the file. The caller closes the session once it has kept the file, or when it ended
 * with nothing. Throws `UnreadableAnswer` for a file that can't be kept, and anything else when nobody
 * answered, so the caller asks again later.
 */
export async function askSession({ engine, sessionId, generationId, body, kind, beforeCopy }: SessionAsk): Promise<SessionStep> {
  const headers = { "App-Job-Id": await appJobId(generationId) };
  const call = (method: "GET" | "POST", path: string, sent?: unknown): Promise<Response> => callSession(engine, sessionId, method, path, headers, sent);

  // Without this the runner's hold on the session lapses, whether or not its model has answered. One that is
  // lost is sent again on the next ask.
  await call("POST", "/heartbeat").catch(() => undefined);
  const asked = await call("POST", "/generate", body);
  if (refuses(asked.status)) return { state: "failed" };
  if (!asked.ok) throw new Error(`The session answered ${asked.status}.`);
  const state = (await json(asked))?.state;
  if (typeof state === "string" && MAKING.has(state)) return { state: "making" };
  if (state !== "completed") return { state: "failed" };

  const result = await call("GET", "/result");
  if (result.status === 202) return { state: "making" };
  if (refuses(result.status)) return { state: "failed" };
  if (!result.ok) throw new Error(`The session answered ${result.status} for its result.`);
  const made = callable((await json(result))?.url);
  if (!made) throw new UnreadableAnswer("The result names no file.");
  await beforeCopy?.();
  return { state: "made", file: await copy(made, kind) };
}
