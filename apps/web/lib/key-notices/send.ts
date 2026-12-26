import { lookup as resolve, type LookupAddress } from "node:dns";
import https from "node:https";
import type { LookupFunction } from "node:net";

import { noticeAddress, type NoticeResult, type SendNotice } from "@livepeer/api-client";

import { signature } from "../webhook/send";
import { isPublicAddress } from "./public-address";

const ANSWER_MS = 10_000;

class NotPublic extends Error {}

/**
 * Looks a name up, and gives an answer only when every address it has is on the public internet. The connection is
 * made to what this answers with, so a name can't be one thing when it is checked and another when it is called.
 */
export function publicLookup(isPublic: (address: string) => boolean = isPublicAddress, ask: typeof resolve = resolve): LookupFunction {
  return (hostname, options, callback) => {
    ask(hostname, { ...options, all: true }, (error, found: LookupAddress[]) => {
      if (error) return callback(error, "", 0);
      const [first] = found;
      if (!first || !found.every(({ address }) => isPublic(address))) return callback(new NotPublic("not a public address"), "", 0);
      if (options.all) return callback(null, found);
      callback(null, first.address, first.family);
    });
  };
}

export interface PublicCallOptions {
  /** For tests, which call a server of their own. */
  request?: typeof https.request;
  lookup?: LookupFunction;
}

/**
 * Calls an address that was typed into the console by someone who may not hold the host, so it must not reach what only
 * the host can: https alone, public addresses alone, followed nowhere else, and nothing it answers is read but its status.
 */
export function callPublic(url: URL, headers: Record<string, string>, body: string, { request = https.request, lookup = publicLookup() }: PublicCallOptions = {}): Promise<NoticeResult> {
  return new Promise<NoticeResult>((done) => {
    const failed = (cause: Error): void =>
      done({ sent: false, problem: cause instanceof NotPublic ? "the address isn't on the public internet" : cause.name === "TimeoutError" || cause.name === "AbortError" ? "the server took too long to answer" : "the server couldn't be reached" });
    const call = request(url, { method: "POST", headers: { ...headers, "content-length": Buffer.byteLength(body) }, lookup, agent: false, signal: AbortSignal.timeout(ANSWER_MS) }, (answer) => {
      const status = answer.statusCode ?? 0;
      answer.destroy();
      if (status >= 200 && status < 300) return done({ sent: true });
      done({ sent: false, problem: status >= 300 && status < 400 ? "the server sent it on to another address, which isn't followed" : `the server answered ${status}` });
    });
    call.on("error", failed);
    call.end(body);
  });
}

/** Calls the address an owner gave a key, signed. */
export function noticeSender({ now = Date.now, ...options }: PublicCallOptions & { now?: () => number } = {}): SendNotice {
  return (to, id, notice) => {
    const address = noticeAddress(to.url);
    if (!address.ok) return Promise.resolve({ sent: false, problem: "the address can't be used" });
    const body = JSON.stringify(notice);
    const seconds = Math.floor(now() / 1000);
    const headers = {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": String(seconds),
      "webhook-signature": signature(Buffer.from(to.secret.replace(/^whsec_/, ""), "base64"), id, seconds, body),
    };
    return callPublic(address.url, headers, body, options);
  };
}
