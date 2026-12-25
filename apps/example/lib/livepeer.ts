import { apiKey, instanceUrl } from "./env";

/** The instance's public API, called with this app's own key. These are the only calls the app makes. */

export interface Making {
  id: string;
  state: "queued" | "running" | "succeeded" | "failed";
  /** The file's address on the instance. Null until it is made, and on sample data, which makes no file. */
  image: string | null;
  hues: number[];
}

/** The instance refused. Its words are for the developer: they are about a key and a balance the app's people don't know of. */
export class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "Refused";
    this.status = status;
  }
}

async function call<T>(method: "GET" | "POST", path: string, body?: object): Promise<T> {
  const response = await fetch(`${instanceUrl()}/api/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${apiKey()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const answer = (await response.json().catch(() => null)) as { error?: { message: string } } | null;
  if (response.ok) return answer as T;
  throw new Refused(response.status, answer?.error?.message ?? `The instance answered ${response.status}.`);
}

/** What the instance makes a picture with, or null when nothing on offer can. */
async function pictureApp(): Promise<string | null> {
  const mediums = await call<Array<{ kind: string; modes: Array<{ value: string; app: string; available: boolean }> }>>("GET", "/studio");
  return mediums.find(({ kind }) => kind === "image")?.modes.find(({ value, available }) => value === "create" && available)?.app ?? null;
}

interface Generation {
  id: string;
  state: Making["state"];
  image: string | null;
  artwork: { hues: number[] };
}

const making = ({ id, state, image, artwork: { hues } }: Generation): Making => ({ id, state, image, hues });

/** `ref` is this app's own name for the attempt. Sending the same one again never makes, or charges for, a second. */
export async function make(prompt: string, ref: string): Promise<Making> {
  const app = await pictureApp();
  if (!app) throw new Refused(503, "Nothing on this instance can make a picture right now.");
  return making(await call<Generation>("POST", "/generations", { kind: "image", app, prompt, aspect: "16:9", operation_ref: ref }));
}

export const follow = async (id: string): Promise<Making> => making(await call<Generation>("GET", `/generations/${encodeURIComponent(id)}`));

/** A picture's file. The instance gives its address without saying which site it is on. */
export const file = (image: string): Promise<Response> => fetch(new URL(image, instanceUrl()), { cache: "no-store" });
