import type { GenerationRequest, MediaKind } from "../types";

/** A result as a runner answered it, ready to keep. */
export interface MadeFile {
  bytes: Uint8Array;
  contentType: string;
}

/** Why a runner's answer couldn't be kept. Never shown to a person as it is. */
export class UnreadableAnswer extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnreadableAnswer";
  }
}

/**
 * How one wire profile is spoken: what is sent for a request, and where the result is in the answer. A
 * capability whose runner declares a profile that isn't here can't be made; nothing is sent on a guess.
 */
export interface WireProfile {
  id: string;
  kind: MediaKind;
  /** The path under the runner's address. */
  path: string;
  /** How long the whole job may take once it starts. */
  timeoutSeconds: number;
  /**
   * Set when the job only opens a session with the runner, and the request follows on the session's own
   * address (`session.ts`). Its `read` is never used: what it made is copied from where the session says.
   */
  session?: true;
  payload(request: GenerationRequest, model: string): Record<string, unknown>;
  read(answer: Uint8Array): MadeFile;
}

/** What a runner serves an app with, read from its description. */
export interface AppProfile {
  app: string;
  profile: WireProfile;
  model: string;
}

/** Each side is a multiple of 16, which is what the models take, and small enough that the answer stays well under the engine's 16 MiB. */
const PICTURE_SIZE: Record<GenerationRequest["aspect"], string> = { "1:1": "1024x1024", "16:9": "1280x720", "9:16": "720x1280" };
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const record = (value: unknown): Record<string, unknown> | null => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

/** The runner standard's `openai.images.v1`: one prompt in, a base64 PNG out. */
const openaiImages: WireProfile = {
  id: "openai.images.v1",
  kind: "image",
  path: "/v1/images/generations",
  timeoutSeconds: 120,
  payload: (request, model) => ({
    model,
    prompt: request.prompt,
    n: 1,
    size: PICTURE_SIZE[request.aspect],
    response_format: "b64_json",
    ...(request.negative_prompt ? { negative_prompt: request.negative_prompt } : {}),
  }),
  read(answer) {
    let parsed: Record<string, unknown> | null;
    try {
      parsed = record(JSON.parse(new TextDecoder().decode(answer)));
    } catch {
      throw new UnreadableAnswer("The answer isn't JSON.");
    }
    const first = Array.isArray(parsed?.data) ? record(parsed.data[0]) : null;
    if (typeof first?.b64_json !== "string") throw new UnreadableAnswer("The answer has no picture in it.");
    const bytes = new Uint8Array(Buffer.from(first.b64_json, "base64"));
    // The profile says PNG, and it is served to browsers as one, so it is checked to be one.
    if (!PNG.every((byte, index) => bytes[index] === byte)) throw new UnreadableAnswer("The picture isn't a PNG.");
    return { bytes, contentType: "image/png" };
  },
};

export const WIRE_PROFILES: ReadonlyArray<WireProfile> = [openaiImages];

/** The profile and model a runner's description declares, when this app speaks it. */
export function runnerProfile(metadata: string | null): { profile: WireProfile; model: string } | null {
  if (!metadata) return null;
  let parsed: Record<string, unknown> | null;
  try {
    parsed = record(JSON.parse(metadata));
  } catch {
    return null;
  }
  const model = record(parsed?.model)?.name;
  if (typeof model !== "string") return null;
  for (const endpoint of Object.values(record(parsed?.endpoints) ?? {})) {
    const profile = WIRE_PROFILES.find((entry) => entry.id === record(endpoint)?.profile);
    if (profile) return { profile, model };
  }
  return null;
}

/**
 * How an app is spoken to, from its runners. The engine picks the runner, so every one of them must declare
 * the same profile and model: a request built for one would fail, after payment, on another.
 */
export function appProfile(app: string, runners: ReadonlyArray<{ metadata: string | null }>): AppProfile | null {
  const declared = runners.map((runner) => runnerProfile(runner.metadata));
  const first = declared[0];
  if (!first || declared.some((entry) => entry?.profile.id !== first.profile.id || entry.model !== first.model)) return null;
  return { app, profile: first.profile, model: first.model };
}
