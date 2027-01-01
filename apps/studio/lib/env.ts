import { randomBytes } from "node:crypto";

import { callGateway, onThisComputer } from "./gateway/call";
import { GATEWAYS_COOKIE, cookieIn, keptIn } from "./gateway/kept";

/** Where Studio and its instance are. */
export interface Addresses {
  /** The Livepeer instance Studio runs on, as people open it. */
  instance: string;
  /** Where people open Studio, which is where the instance sends them back to. */
  app: string;
  /** Where Studio itself reaches the instance, when that isn't the address people use. */
  inside: string | null;
  /** Whether people choose the instance themselves, so it is an address nobody here has vouched for. */
  chosen: boolean;
}

/** Whether this is a Studio for any gateway (`docs/any-gateway.md`). */
export const anyGateway = (): boolean => process.env.ANY_GATEWAY === "1";

/** Nobody has said which gateway to use yet. */
export class NoGateway extends Error {
  constructor() {
    super("No gateway has been chosen.");
    this.name = "NoGateway";
  }
}

/** Whether Studio itself is on someone's own computer. */
export const runsLocally = (app: string): boolean => onThisComputer(new URL(app).hostname);

/** Where people open a Studio for any gateway. It is told, since a request could say anything. */
export function ownAddress(): string {
  if (!process.env.APP_URL) throw new Error("Set APP_URL to the address people open Studio at. ANY_GATEWAY needs it.");
  return originOf(process.env.APP_URL);
}

const originOf = (address: string): string => new URL(address).origin;

/**
 * Where the gateway sends people back to, when that isn't Studio's own page. The desktop app says it: people sign in with
 * their usual browser there, and it waits for them at an address of its own (`docs/desktop.md`).
 */
export const signInReturn = (app: string): string => process.env.SIGN_IN_RETURN || `${app}/studio/callback`;

/** The kind of window the desktop app opened Studio in, or null in a browser. On a Mac the page leaves room for the window's buttons. */
export function desktopWindow(): "mac" | "plain" | null {
  const said = process.env.DESKTOP_WINDOW;
  return said === "mac" ? "mac" : said ? "plain" : null;
}

/** In the desktop app, whether a request comes from its own window. Any other program or page on the computer could ask too. */
export const fromOwnWindow = (headers: Pick<Headers, "get">): boolean => !process.env.DESKTOP_KEY || headers.get("x-studio-window") === process.env.DESKTOP_KEY;

/** The instance says its public address on each request it passes on, for a Studio that runs beside it and is told no other. */
const TOLD = "x-livepeer-origin";

/**
 * Studio runs in one of three ways. For any gateway (`ANY_GATEWAY`) it goes by the one kept in the browser, or starts
 * at `LIVEPEER_URL`. By itself it is told its own address and the instance's (`APP_URL`, `LIVEPEER_URL`).
 * Beside an instance that passes requests on to it, it is told only how to reach that instance (`LIVEPEER_INTERNAL_URL`),
 * and both are at the address the person opened. Nothing but the instance may be able to reach it then.
 */
export function addressesFrom(headers: Pick<Headers, "get">): Addresses {
  const { LIVEPEER_URL, LIVEPEER_INTERNAL_URL, APP_URL } = process.env;
  if (anyGateway()) {
    const app = ownAddress();
    const instance = keptIn(cookieIn(headers.get("cookie"), GATEWAYS_COOKIE), appSecret())?.current ?? startingGateway();
    if (!instance) throw new NoGateway();
    return { instance, app, inside: null, chosen: true };
  }
  const inside = LIVEPEER_INTERNAL_URL ? originOf(LIVEPEER_INTERNAL_URL) : null;
  if (LIVEPEER_URL || !inside) return { instance: originOf(LIVEPEER_URL || "http://localhost:3100"), app: originOf(APP_URL || "http://localhost:3300"), inside, chosen: false };
  const told = headers.get(TOLD);
  if (!told) throw new Error("Studio runs beside an instance, and this request didn't come through it. Open Studio at the instance's address, or set LIVEPEER_URL and APP_URL.");
  return { instance: originOf(told), app: originOf(told), inside, chosen: false };
}

/** The gateway someone who has chosen none starts on. */
export const startingGateway = (): string | null => (process.env.LIVEPEER_URL ? originOf(process.env.LIVEPEER_URL) : null);

/** Asks the instance something. At an inside address it is told which one people use, since it goes by that. */
export function reach({ instance, inside, app, chosen }: Addresses, path: string, init: RequestInit = {}): Promise<Response> {
  if (chosen) return callGateway(`${instance}${path}`, init, { local: runsLocally(app) });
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
