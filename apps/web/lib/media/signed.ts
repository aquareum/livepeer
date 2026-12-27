import "server-only";

import type { UploadTicket } from "@livepeer/api-client";

import { forwardToStorage } from "./forward";
import { DISK_ROUTE, diskInUse, storageBehindApp } from "./storage";

/**
 * The server using a signed address itself, for a client that sent a file inside its request or wants one inside
 * the answer. An address on this instance is answered here, without a request to its own front door.
 */

const FILE_MS = 60_000;

const onDisk = (address: string): { key: string; query: URLSearchParams } => {
  const url = new URL(address, "http://instance");
  return { key: url.pathname.slice(DISK_ROUTE.length + 1), query: url.searchParams };
};

/** Sends a file where an upload ticket says to. False when storage didn't take it. */
export async function sendTo({ url, method, headers }: UploadTicket, bytes: Uint8Array): Promise<boolean> {
  const body = new Blob([new Uint8Array(bytes)]);
  if (!url.startsWith("/")) return (await fetch(url, { method, headers, body, signal: AbortSignal.timeout(FILE_MS), cache: "no-store" })).ok;
  const behind = storageBehindApp(url);
  if (behind) return (await forwardToStorage(behind, { method, headers: new Headers({ ...headers, "Content-Length": String(bytes.byteLength) }), body: body.stream(), signal: AbortSignal.timeout(FILE_MS) })).ok;
  const status = await diskInUse()?.receive({ ...onDisk(url), contentType: headers["Content-Type"] ?? null, body: body.stream() });
  return status === 200;
}

/** Reads the file a signed address is for. Null when it isn't there. */
export async function readFrom(address: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (address.startsWith("/") && !storageBehindApp(address)) {
    const { key, query } = onDisk(address);
    const file = await diskInUse()?.open(key, query);
    return file ? { bytes: new Uint8Array(await new Response(file.body).arrayBuffer()), contentType: file.contentType } : null;
  }
  const behind = storageBehindApp(address);
  const signal = AbortSignal.timeout(FILE_MS);
  const response = behind ? await forwardToStorage(behind, { method: "GET", headers: new Headers(), body: null, signal }) : await fetch(address, { signal, cache: "no-store" });
  return response.ok ? { bytes: new Uint8Array(await response.arrayBuffer()), contentType: response.headers.get("content-type") ?? "" } : null;
}
