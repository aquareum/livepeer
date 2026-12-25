import { SESSION_APPS, isSessionApp, type SessionApp } from "@livepeer/config/session-apps";

import type { GenerationRequest, MediaKind } from "../types";
import { UnreadableAnswer, WIRE_PROFILES, appProfile, type AppProfile, type MadeFile, type WireProfile } from "./profiles";

/**
 * Asking a model that an orchestrator serves only as a session (docs/generation.md, section 17). The engine's
 * job opens the session and answers with its addresses; the request to the model follows on the session's own
 * address, which the engine at the pin does not send. This file is that second half, and goes when the engine
 * sends it.
 */

/** How one session app is asked: the model its runners serve, and a request as that model's own input. */
interface SessionModel {
  /** The model's id on its host, which the runner checks against the session. */
  model: string;
  input(request: GenerationRequest): Record<string, unknown>;
}

const FLUX_SIZE: Record<GenerationRequest["aspect"], string> = { "1:1": "square_hd", "16:9": "landscape_16_9", "9:16": "portrait_16_9" };

/** What both Grok Imagine models take: a length in whole seconds, from 1 to 15. */
const grokInput = (request: GenerationRequest): Record<string, unknown> => ({
  prompt: request.prompt,
  aspect_ratio: request.aspect,
  ...(request.duration_seconds ? { duration: Math.min(15, Math.max(1, Math.round(request.duration_seconds))) } : {}),
  ...(request.resolution ? { resolution: request.resolution } : {}),
});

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
};

const KIND: Record<(typeof SESSION_APPS)[SessionApp]["serves"], MediaKind> = { "text-to-image": "image", "text-to-video": "video" };

/** What is sent to a session to have its model make something. The same body again changes nothing. */
export function sessionRequest(app: string, request: GenerationRequest): Record<string, unknown> | null {
  if (!isSessionApp(app)) return null;
  const { model, input } = SESSION_MODELS[app];
  return { model_id: model, ...input(request) };
}

const unread = (): never => {
  throw new UnreadableAnswer("A session's result is read from its own address.");
};

/** Opening a session is one quick paid call, whatever the model then takes to make something. */
const sessionProfile = (kind: MediaKind): WireProfile => ({
  id: `session.${kind}.v1`,
  kind,
  path: "",
  timeoutSeconds: 60,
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
const CALL_MS = 20_000;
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

/**
 * Moves one session on: sends its request (again, which changes nothing once sent), and when its model has
 * made something copies the file and closes the session. `opened` is the engine's stored answer to the job
 * that opened it. Throws only when an address didn't answer, so the caller asks again later.
 */
export async function askSession(opened: Uint8Array, body: Record<string, unknown>, kind: MediaKind): Promise<SessionStep> {
  let addresses: Record<string, unknown> | null;
  try {
    addresses = record(JSON.parse(new TextDecoder().decode(opened)));
  } catch {
    return { state: "failed" };
  }
  const app = callable(addresses?.app_url);
  const control = callable(addresses?.control_url);
  if (!app) return { state: "failed" };
  const at = (path: string): URL => new URL(`${app.pathname.replace(/\/$/, "")}${path}`, app);
  const stop = async (): Promise<void> => {
    if (control) await fetch(new URL(`${control.pathname.replace(/\/$/, "")}/stop`, control), { method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(CALL_MS) }).catch(() => undefined);
  };

  // Without this the runner's hold on the session lapses about 70 seconds after it opened, whether or not its
  // model has answered. One that is lost is sent again on the next ask.
  await fetch(at("/heartbeat"), { method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(CALL_MS) }).catch(() => undefined);
  const asked = await fetch(at("/generate"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(CALL_MS) });
  // A session that has closed, or that refuses the request, will never make it.
  if (asked.status >= 400 && asked.status < 500 && asked.status !== 408 && asked.status !== 429) {
    await stop();
    return { state: "failed" };
  }
  if (!asked.ok) throw new Error(`The session answered ${asked.status}.`);
  const state = (await json(asked))?.state;
  if (typeof state === "string" && MAKING.has(state)) return { state: "making" };
  if (state !== "completed") {
    await stop();
    return { state: "failed" };
  }

  const result = await fetch(at("/result"), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(CALL_MS) });
  if (result.status === 202) return { state: "making" };
  if (!result.ok) throw new Error(`The session answered ${result.status} for its result.`);
  const made = callable((await json(result))?.url);
  try {
    if (!made) throw new UnreadableAnswer("The result names no file.");
    const file = await copy(made, kind);
    await stop();
    return { state: "made", file };
  } catch (cause) {
    // A file that can't be kept never will be. One whose host didn't answer is asked for again.
    if (cause instanceof UnreadableAnswer) await stop();
    throw cause;
  }
}
