import { cookies } from "next/headers";

import { instanceUrl } from "./env";
import { SESSION_COOKIE, tokensIn } from "./session";

/** The instance's public API, for whoever is signed in. These are the only calls this app makes for them. */

/** An amount as the instance says it: in dollars where its owner pays for everyone, and in credits otherwise. */
export interface Amount {
  credits: number;
  usd?: string;
}

export interface Quote extends Amount {
  /** The price depends on how long it takes, so this is an estimate. */
  approximate: boolean;
  affordable: boolean;
}

export interface Picture {
  id: string;
  title: string;
  /** Null on an instance that runs on sample data, which makes no file. */
  image: string | null;
  hues: number[];
}

export interface Making {
  id: string;
  state: "queued" | "running" | "succeeded" | "failed";
  prompt: string;
  failure: string | null;
}

/** The instance refused, in its own words and with its own code. */
export class Refused extends Error {
  readonly status: number;
  readonly code: string | null;
  constructor(status: number, message: string, code: string | null) {
    super(message);
    this.name = "Refused";
    this.status = status;
    this.code = code;
  }
}

/** Whether a refusal means the person has to sign in again. */
export const signedOut = (cause: unknown): boolean => cause instanceof Refused && cause.status === 401;

async function call<T>(method: "GET" | "POST", path: string, body?: object): Promise<T> {
  const tokens = tokensIn((await cookies()).get(SESSION_COOKIE)?.value);
  if (!tokens) throw new Refused(401, "Sign in first.", "signed_out");
  const response = await fetch(`${instanceUrl()}/api/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${tokens.access}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const answer = (await response.json().catch(() => null)) as { error?: { message: string; code?: string } } | null;
  if (response.ok) return answer as T;
  if (!answer?.error) throw new Error(`The instance answered ${response.status}.`);
  throw new Refused(response.status, answer.error.message, answer.error.code ?? null);
}

/** Who signed in, or null on an instance whose owner hasn't said they trust this app: it isn't told. */
export async function person(): Promise<{ name: string; email: string | null } | null> {
  try {
    return await call("GET", "/me");
  } catch (cause) {
    if (cause instanceof Refused && cause.code === "account_required") return null;
    throw cause;
  }
}

/** What the instance makes a picture with, or null when nothing on offer can. */
export async function pictureApp(): Promise<string | null> {
  const mediums = await call<Array<{ kind: string; modes: Array<{ value: string; app: string; available: boolean }> }>>("GET", "/studio");
  return mediums.find(({ kind }) => kind === "image")?.modes.find(({ value, available }) => value === "create" && available)?.app ?? null;
}

/** What one picture costs. The price comes before anything is made. */
export const quote = (app: string): Promise<Quote> => call("GET", `/generations/quote?${new URLSearchParams({ kind: "image", app })}`);

interface Generation {
  id: string;
  state: Making["state"];
  request: { prompt: string };
  failure: { message: string } | null;
}

const making = ({ id, state, request: { prompt }, failure }: Generation): Making => ({ id, state, prompt, failure: failure?.message ?? null });

/** `ref` is this app's own name for the attempt. Sending the same one again never makes, or charges for, a second. */
export const make = async (app: string, prompt: string, ref: string): Promise<Making> => making(await call<Generation>("POST", "/generations", { kind: "image", app, prompt, aspect: "16:9", operation_ref: ref }));

export const follow = async (id: string): Promise<Making> => making(await call<Generation>("GET", `/generations/${encodeURIComponent(id)}`));

/** A picture still being made, so that closing the page and coming back finds it. */
export async function unfinished(): Promise<Making | null> {
  const open = await call<Array<Generation & { request: { kind: string } }>>("GET", "/generations?open=true");
  const found = open.find(({ request: { kind } }) => kind === "image");
  return found ? making(found) : null;
}

/** The person's pictures, newest first. The instance gives a file's address without saying which site it is on. */
export async function pictures(): Promise<Picture[]> {
  const items = await call<Array<{ id: string; title: string; image: string | null; artwork: { hues: number[] } }>>("GET", "/library?kind=image");
  return items.map(({ id, title, image, artwork }) => ({ id, title, image: image && new URL(image, instanceUrl()).toString(), hues: artwork.hues }));
}
