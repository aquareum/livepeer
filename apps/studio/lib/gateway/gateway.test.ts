import type { lookup } from "node:dns";
import http from "node:http";
import type https from "node:https";
import type { AddressInfo } from "node:net";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { addressesFrom, NoGateway } from "../env";
import { seal } from "../seal";
import { sealedTokens, sessionCookie, tokensAt } from "../session";
import { callGateway, guardedLookup } from "./call";
import { dropped, GATEWAYS_COOKIE, keptIn, sealedKept, using, without, type KeptGateway } from "./kept";
import { listedIn } from "./listed";
import { described } from "./look";
import { isPublicAddress } from "./public-address";
import { readTyped } from "./typed";

const SECRET = "a-secret-of-at-least-32-characters";
const ACME: KeptGateway = { url: "https://video.acme.example", name: "Acme", symbol: null, tint: true, color: null };
const HARBOUR: KeptGateway = { ...ACME, url: "https://video.harbour.example", name: "Harbour Films" };
const at = (instance: string) => ({ instance, app: "https://studio.example", inside: null, chosen: true });

beforeEach(() => {
  vi.stubEnv("ANY_GATEWAY", "1");
  vi.stubEnv("APP_URL", "https://studio.example");
  vi.stubEnv("APP_SECRET", SECRET);
  vi.stubEnv("LIVEPEER_URL", "");
});
afterEach(() => void vi.unstubAllEnvs());

describe("calling an address someone typed", () => {
  let server: http.Server;
  let port: number;
  const got: string[] = [];
  beforeAll(async () => {
    server = http.createServer((request, response) => {
      got.push(`${request.method} ${request.url}`);
      if (request.url === "/away") return void response.writeHead(302, { location: "/ok" }).end();
      if (request.url === "/long") return void response.end(Buffer.alloc(9 * 1024 * 1024));
      let body = "";
      request.on("data", (part) => (body += String(part)));
      request.on("end", () => response.writeHead(request.url === "/no" ? 401 : 200).end(JSON.stringify({ body, type: request.headers["content-type"] ?? null })));
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    port = (server.address() as AddressInfo).port;
  });
  beforeEach(() => void (got.length = 0));
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });
  const here = (path: string) => `http://localhost:${port}${path}`;
  /** The test's own server, called without the encryption it has no certificate for. */
  const plain = ((url: URL, options: http.RequestOptions, answer: (response: http.IncomingMessage) => void) => http.request(new URL(url.href.replace("https:", "http:")), { ...options, agent: false }, answer)) as unknown as typeof https.request;

  it("is never this server itself or its network, by a name or a number", async () => {
    for (const address of [here("/ok"), `https://127.0.0.1:${port}/ok`, `https://[::1]:${port}/ok`, "https://10.0.0.1/", "https://8.8.8.8/", "http://video.example/", "https://user:pass@video.example/"]) await expect(callGateway(address, {}, { local: false })).rejects.toThrow();
    // A name that turns out to be this machine's, though it looks like any other.
    const ask = ((_name: string, _options: unknown, answer: (error: null, found: Array<{ address: string; family: number }>) => void) => answer(null, [{ address: "127.0.0.1", family: 4 }])) as unknown as typeof lookup;
    await expect(callGateway(`https://video.example:${port}/ok`, {}, { local: false, request: plain, lookup: guardedLookup(isPublicAddress, ask) })).rejects.toThrow("public internet");
    expect(got).toEqual([]);
  });

  it("isn't a name with one public address and one private", async () => {
    const named = (...addresses: string[]) => {
      const ask = ((_name: string, _options: unknown, answer: (error: null, found: Array<{ address: string; family: number }>) => void) => answer(null, addresses.map((address) => ({ address, family: 4 })))) as unknown as typeof lookup;
      return new Promise((done) => guardedLookup(isPublicAddress, ask)("video.example", { all: true }, (error, found) => done(error ? "refused" : found)));
    };
    expect(await named("8.8.8.8", "10.0.0.1")).toBe("refused");
    expect(await named("169.254.169.254")).toBe("refused");
    expect(await named()).toBe("refused");
    expect(await named("8.8.8.8", "9.9.9.9")).toHaveLength(2);
  });

  it("is this computer when Studio runs on it, with what was sent and what came back", async () => {
    const local = { local: true };
    expect(await (await callGateway(here("/ok"), { method: "POST", body: new URLSearchParams({ a: "b" }) }, local)).json()).toEqual({ body: "a=b", type: "application/x-www-form-urlencoded;charset=UTF-8" });
    expect((await callGateway(here("/no"), {}, local)).status).toBe(401);
  });

  it("is followed nowhere else, and read only so far", async () => {
    await expect(callGateway(here("/away"), {}, { local: true })).rejects.toThrow("isn't followed");
    await expect(callGateway(here("/long"), {}, { local: true })).rejects.toThrow("too long");
    expect(got).toEqual(["GET /away", "GET /long"]);
  });
});

describe("what someone puts in the box", () => {
  const read = (text: string, local = false) => readTyped(text, { local });
  it("is an address however it is written, or an invitation's link", () => {
    for (const text of ["video.acme.example", " https://video.acme.example/ ", "http://video.acme.example/studio?x=1", "HTTPS://Video.Acme.example"]) expect(read(text)).toEqual({ kind: "gateway", url: "https://video.acme.example", invitation: null });
    expect(read("https://video.acme.example/invite/abc_DEF-123")).toEqual({ kind: "gateway", url: "https://video.acme.example", invitation: "abc_DEF-123" });
  });
  it("says so when it is on their own computer or network", () => {
    expect(read("localhost:3100")).toEqual({ kind: "here", url: "http://localhost:3100" });
    for (const text of ["192.168.1.20:3100", "http://studio.local", "https://10.0.0.4"]) expect(read(text).kind).toBe("here");
    expect(read("localhost:3100", true)).toEqual({ kind: "gateway", url: "http://localhost:3100", invitation: null });
  });
  it("is nothing when it is neither", () => {
    for (const text of ["", "acme", "a b.com", "https://user:pass@acme.example", "ftp://acme.example", "x".repeat(600)]) expect(read(text)).toEqual({ kind: "nothing" });
  });
});

describe("the gateways a browser keeps", () => {
  const headers = (cookie?: string) => new Headers(cookie ? { cookie } : {});

  it("puts the latest first, and moves on when one is forgotten", () => {
    const both = using(using(null, ACME), HARBOUR);
    expect(both).toEqual({ current: HARBOUR.url, used: [HARBOUR, ACME] });
    expect(using(both, ACME).used).toHaveLength(2);
    expect(without(both, HARBOUR.url)).toEqual({ current: ACME.url, used: [ACME] });
    expect(without(both, ACME.url)?.current).toBe(HARBOUR.url);
    expect(without(using(null, ACME), ACME.url)).toBeNull();
  });

  it("fits in a cookie, however many there are and whatever they call themselves", () => {
    let kept = using(null, ACME);
    for (let n = 0; n < 12; n += 1) kept = using(kept, { url: `https://${"g".repeat(60)}${n}.example`, name: "n".repeat(500), symbol: `https://pictures.example/${"p".repeat(170)}`, tint: true, color: "#112233" });
    expect(sealedKept(kept, SECRET).length).toBeLessThan(3900);
  });

  it("says which made room, so their sign-ins go too", () => {
    let kept = using(null, ACME);
    for (let n = 0; n < 5; n += 1) kept = using(kept, { ...HARBOUR, url: `https://${n}.example` });
    expect(dropped(kept, using(kept, ACME))).toEqual([]);
    const more = using(using(null, HARBOUR), ACME);
    expect(dropped(null, more)).toEqual([]);
    expect(dropped(kept, using(kept, HARBOUR))).toEqual([ACME.url]);
  });

  it("goes by the one in use, then the one Studio starts with, then none", () => {
    const cookie = `theme=dark; ${GATEWAYS_COOKIE}=${sealedKept(using(null, ACME), SECRET)}`;
    expect(addressesFrom(headers(cookie))).toEqual(at(ACME.url));
    expect(() => addressesFrom(headers())).toThrow(NoGateway);
    // One this server didn't write counts for nothing.
    expect(() => addressesFrom(headers(`${GATEWAYS_COOKIE}=${seal(using(null, ACME), "another-secret")}`))).toThrow(NoGateway);
    vi.stubEnv("LIVEPEER_URL", "https://start.example/");
    expect(addressesFrom(headers()).instance).toBe("https://start.example");
    expect(keptIn("nonsense", SECRET)).toBeNull();
  });

  it("never gives one gateway's sign-in to another", () => {
    const tokens = { access: "a", refresh: "r", expiresAt: 1, clientId: "c" };
    const [acme, harbour] = [at(ACME.url), at(HARBOUR.url)];
    const jar = new Map([[sessionCookie(acme), { value: sealedTokens(acme, tokens) }]]);
    expect(tokensAt(acme, jar)).toMatchObject(tokens);
    expect(tokensAt(harbour, jar)).toBeNull();
    // Nor when the cookie is moved to where the other's is looked for.
    jar.set(sessionCookie(harbour), jar.get(sessionCookie(acme))!);
    expect(tokensAt(harbour, jar)).toBeNull();
  });
});

describe("what a gateway says of itself", () => {
  const said = { name: " Acme ", logo: { symbol: "/mark.svg", wordmark: null, tint: false }, theme: { dark: { brand: "#3B6FE0" }, light: {} }, sign_in: { methods: ["google", "magic", "email"], sign_up: "invite" } };
  const read = (more: object) => described(at(ACME.url), { ...said, ...more } as never);

  it("is kept to what it should be", () => {
    expect(read({})).toEqual({ url: ACME.url, name: "Acme", symbol: `${ACME.url}/mark.svg`, tint: false, color: "#3b6fe0", methods: ["google", "email"], open: false });
    expect(read({ logo: { symbol: "javascript:alert(1)" }, theme: { dark: { brand: "red;background:url(x)" } } })).toMatchObject({ symbol: null, color: null });
    expect(read({ name: "" })).toBeNull();
  });

  it("has Livepeer's mark only if it is called Livepeer", () => {
    const logo = { symbol: "/brand/livepeer-symbol.svg", wordmark: null, tint: true };
    expect(read({ logo })).toMatchObject({ symbol: null });
    expect(read({ name: "Livepeer", logo })).toMatchObject({ symbol: `${ACME.url}/brand/livepeer-symbol.svg` });
  });

  it("is nothing without a name or a way in", () => {
    expect(read({ sign_in: null })).toBeNull();
  });

  it("lists the ones open to anyone, and stops at a setting it can't read", () => {
    expect(listedIn(undefined)).toEqual([]);
    expect(listedIn('[{"url":"https://a.example/x","price":" Free to start ","recommended":true},{"url":"https://b.example","price":"Pay for what you make"}]')).toEqual([
      { url: "https://a.example", price: "Free to start", recommended: true, terms: null, privacy: null },
      { url: "https://b.example", price: "Pay for what you make", recommended: false, terms: null, privacy: null },
    ]);
    for (const setting of ["{", "{}", '[{"url":"a"}]', '[{"url":"https://a.example"}]', '[{"url":"https://a.example","price":"Free","terms":"javascript:alert(1)"}]']) expect(() => listedIn(setting)).toThrow("GATEWAYS");
  });
});
