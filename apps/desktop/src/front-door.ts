import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { SIGNED_IN } from "./addresses.ts";

/** Where the browser brings a sign-in back to this app (RFC 8252, 7.3). */
export interface FrontDoor {
  /** What a gateway is told to send people back to. */
  address: string;
  /** Someone is away signing in. Only their answer is let in, and once. */
  expect(state: string): void;
  forget(): void;
  close(): void;
}

const PAGE = (title: string, words: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>:root{color-scheme:dark light}body{margin:0;min-height:100dvh;display:grid;place-content:center;text-align:center;font:15px/1.5 system-ui,sans-serif;background:light-dark(#f4f4f5,#0a0a0a);color:light-dark(#0a0a0a,#fafafa)}h1{margin:0;font-size:22px;font-weight:600}p{margin:8px 0 0;opacity:.6}</style>
<h1>${title}</h1><p>${words}</p></html>`;

/** `onAnswer` is given what the gateway said, as the query it came with. */
export async function openFrontDoor(onAnswer: (query: string) => void): Promise<FrontDoor> {
  let expected: string | null = null;
  let address = "";
  const server = createServer((request, response) => {
    const answer = (status: number, page: string): void => void response.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'", "Referrer-Policy": "no-referrer", Connection: "close" }).end(page);
    const url = URL.canParse(request.url ?? "", address) ? new URL(request.url ?? "", address) : null;
    // The name it was asked for by has to be this one, so no site can point a name of its own here.
    if (request.method !== "GET" || request.headers.host !== new URL(address).host || url?.pathname !== SIGNED_IN) return answer(404, PAGE("Nothing here", "You can close this page."));
    if (expected === null || url.searchParams.get("state") !== expected) return answer(400, PAGE("This sign-in has run out", "Go back to Livepeer Studio and sign in again."));
    expected = null;
    answer(200, PAGE("Go back to Livepeer Studio", "You can close this page."));
    onAnswer(url.search);
  });
  await new Promise<void>((done, fail) => server.once("error", fail).listen(0, "127.0.0.1", done));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}${SIGNED_IN}`;
  return {
    address,
    expect: (state) => void (expected = state),
    forget: () => void (expected = null),
    close: () => void server.close(),
  };
}
