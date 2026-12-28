import { lookup as resolve, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";

import { isPublicAddress } from "./public-address";

/** How long a gateway has to answer a question, and to do something that may wait for a reply to be written. */
const READ_MS = 10_000;
const DO_MS = 120_000;
const MOST_BYTES = 8 * 1024 * 1024;

/** A gateway that wasn't called, or whose answer isn't taken. Its message is for whoever runs Studio. */
export class NotCalled extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotCalled";
  }
}

/** Whether a host is the computer it is said on. */
export const onThisComputer = (hostname: string): boolean => hostname === "localhost" || hostname === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(hostname);
const isLoopback = (address: string): boolean => address === "::1" || address.startsWith("127.");

/**
 * Looks a name up, and gives an answer only when every address it has is allowed. The connection is made to what this
 * answers with, so a name can't be one thing when it is checked and another when it is called.
 */
export function guardedLookup(allowed: (address: string) => boolean, ask: typeof resolve = resolve): LookupFunction {
  return (hostname, options, callback) => {
    ask(hostname, { ...options, all: true }, (error, found: LookupAddress[]) => {
      if (error) return callback(error, "", 0);
      const [first] = found;
      if (!first || !found.every(({ address }) => allowed(address))) return callback(new NotCalled("That name isn't on the public internet."), "", 0);
      if (options.all) return callback(null, found);
      callback(null, first.address, first.family);
    });
  };
}

const publicly = guardedLookup(isPublicAddress);
const locally = guardedLookup(isLoopback);
// Connections are kept for the next call to the same gateway. Each was checked when it was made.
const kept = { keepAlive: true, maxSockets: 32, maxFreeSockets: 4, maxTotalSockets: 512 };
const agents = { https: new https.Agent(kept), http: new http.Agent(kept) };

export interface CallOptions {
  /** Whether Studio itself runs on someone's own computer, and so may call that computer. */
  local: boolean;
  /** For tests, which call a server of their own. */
  request?: typeof https.request;
  lookup?: LookupFunction;
}

/** The way to an address, or a refusal to go there: https by name on the public internet, or this computer from itself. */
function wayTo(url: URL, { local, request, lookup }: CallOptions) {
  if (onThisComputer(url.hostname)) {
    if (!local) throw new NotCalled("That address is this server's own.");
    return url.protocol === "https:" ? { request: https.request, lookup: locally, agent: agents.https } : { request: http.request, lookup: locally, agent: agents.http };
  }
  if (url.protocol !== "https:" || isIP(url.hostname.replace(/^\[|\]$/g, "")) !== 0 || url.username || url.password) throw new NotCalled("A gateway is called over https, by its name.");
  return { request: request ?? https.request, lookup: lookup ?? publicly, agent: agents.https };
}

function once(url: URL, init: RequestInit, options: CallOptions): Promise<Response> {
  const way = wayTo(url, options);
  const method = init.method ?? "GET";
  const body = init.body === undefined || init.body === null ? null : init.body instanceof URLSearchParams || typeof init.body === "string" ? init.body.toString() : undefined;
  if (body === undefined) throw new TypeError("A gateway is sent words only.");
  const headers = new Headers(init.headers);
  if (init.body instanceof URLSearchParams && !headers.has("content-type")) headers.set("content-type", "application/x-www-form-urlencoded;charset=UTF-8");
  if (body !== null) headers.set("content-length", String(Buffer.byteLength(body)));
  return new Promise<Response>((done, fail) => {
    const signal = AbortSignal.timeout(method === "GET" ? READ_MS : DO_MS);
    const call = way.request(url, { method, headers: Object.fromEntries(headers), lookup: way.lookup, agent: way.agent, signal }, (answer) => {
      const status = answer.statusCode ?? 0;
      const refuse = (why: string): void => {
        answer.destroy();
        fail(new NotCalled(why));
      };
      if (status < 200 || status > 599) return refuse(`The gateway answered ${status}.`);
      if (status >= 300 && status < 400) return refuse("The gateway sent it on to another address, which isn't followed.");
      const parts: Buffer[] = [];
      let size = 0;
      answer.on("data", (part: Buffer) => {
        size += part.length;
        if (size > MOST_BYTES) return refuse("The gateway's answer is too long.");
        parts.push(part);
      });
      answer.on("error", fail);
      answer.on("end", () => done(new Response(status === 204 || status === 205 ? null : Buffer.concat(parts), { status })));
    });
    call.on("error", (cause: NodeJS.ErrnoException) => fail(call.reusedSocket && cause.code === "ECONNRESET" ? new Stale() : cause));
    call.end(body ?? undefined);
  });
}

/** A kept connection the gateway had closed by the time it was used again. */
class Stale extends Error {}

/**
 * Calls an address a stranger may have typed. It must not reach what only this server can: public addresses alone,
 * followed nowhere else, for so long and no longer, and no more of an answer than fits.
 */
export async function callGateway(address: string, init: RequestInit, options: CallOptions): Promise<Response> {
  const url = new URL(address);
  try {
    return await once(url, init, options);
  } catch (cause) {
    // Only a question can be asked twice.
    if (cause instanceof Stale && (init.method ?? "GET") === "GET") return once(url, init, options);
    throw cause;
  }
}
