import { randomBytes } from "node:crypto";

/** Where Studio and its instance are. */
export interface Addresses {
  /** The Livepeer instance Studio runs on, as people open it. */
  instance: string;
  /** Where people open Studio, which is where the instance sends them back to. */
  app: string;
  /** Where Studio itself reaches the instance, when that isn't the address people use. */
  inside: string | null;
}

const originOf = (address: string): string => new URL(address).origin;

/** The instance says its public address on each request it passes on, for a Studio that runs beside it and is told no other. */
const TOLD = "x-livepeer-origin";

/**
 * Studio runs in one of two ways. By itself it is told its own address and the instance's (`APP_URL`, `LIVEPEER_URL`).
 * Beside an instance that passes requests on to it, it is told only how to reach that instance (`LIVEPEER_INTERNAL_URL`),
 * and both are at the address the person opened. Nothing but the instance may be able to reach it then.
 */
export function addressesFrom(headers: Pick<Headers, "get">): Addresses {
  const { LIVEPEER_URL, LIVEPEER_INTERNAL_URL, APP_URL } = process.env;
  const inside = LIVEPEER_INTERNAL_URL ? originOf(LIVEPEER_INTERNAL_URL) : null;
  if (LIVEPEER_URL || !inside) return { instance: originOf(LIVEPEER_URL || "http://localhost:3100"), app: originOf(APP_URL || "http://localhost:3300"), inside };
  const told = headers.get(TOLD);
  if (!told) throw new Error("Studio runs beside an instance, and this request didn't come through it. Open Studio at the instance's address, or set LIVEPEER_URL and APP_URL.");
  return { instance: originOf(told), app: originOf(told), inside };
}

/** Asks the instance something. At an inside address it is told which one people use, since it goes by that. */
export function reach({ instance, inside }: Addresses, path: string, init: RequestInit = {}): Promise<Response> {
  if (!inside) return fetch(`${instance}${path}`, init);
  const known = new URL(instance);
  const headers = new Headers(init.headers);
  headers.set("x-forwarded-host", known.host);
  headers.set("x-forwarded-proto", known.protocol.replace(":", ""));
  return fetch(`${inside}${path}`, { ...init, headers });
}

/** On the process, because Next.js loads this file separately for the page, the proxy and each route. */
const run = globalThis as { studioSecret?: string };

/** Seals the cookies. In development one is made up for each run, so restarting signs everyone out. */
export function appSecret(): string {
  const secret = process.env.APP_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("Set APP_SECRET to 32 or more random characters.");
  return (run.studioSecret ??= randomBytes(32).toString("base64url"));
}
