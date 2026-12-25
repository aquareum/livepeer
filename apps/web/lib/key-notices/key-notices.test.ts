import type { lookup } from "node:dns";
import http from "node:http";
import type https from "node:https";
import type { AddressInfo } from "node:net";

import { memoryKeyNoticeStore, type GenerationNotice, type KeyNoticeStore } from "@livepeer/api-client";
import { schema } from "@livepeer/db";
import { testDatabase } from "@livepeer/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { signature } from "../webhook/send";
import { postgresKeyNoticeStore } from "./postgres";
import { isPublicAddress } from "./public-address";
import { noticeSender, publicLookup } from "./send";

const KEY = Buffer.alloc(32, 7);
const secret = `whsec_${KEY.toString("base64")}`;
const notice: GenerationNotice = { type: "generation.succeeded", timestamp: "2026-12-25T12:00:00.000Z", data: { id: "gen_1", state: "succeeded", media_id: "med_1", failure_code: null } };

describe("a public address", () => {
  it("is no machine's own, no private network's and nothing that leads to one", () => {
    for (const address of ["0.0.0.0", "10.1.2.3", "100.64.0.1", "127.0.0.1", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.0.0.1", "192.168.1.1", "198.18.0.1", "224.0.0.1", "255.255.255.255", "::", "::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "64:ff9b::a00:1", "fd12:3456::1", "fe80::1", "ff02::1", "2002:7f00:1::", "2001:0:1::", "2001:db8::1", "localhost", ""]) expect([address, isPublicAddress(address)]).toEqual([address, false]);
    for (const address of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700::1111", "2a00:1450:4001::1"]) expect([address, isPublicAddress(address)]).toEqual([address, true]);
  });
});

describe("a notice", () => {
  let server: http.Server;
  let port = 0;
  const got: Array<{ url: string; headers: http.IncomingHttpHeaders; body: string }> = [];
  beforeAll(async () => {
    server = http.createServer((request, response) => {
      let body = "";
      request.on("data", (chunk: Buffer) => (body += chunk.toString()));
      request.on("end", () => {
        got.push({ url: request.url ?? "", headers: request.headers, body });
        const status = Number(request.url?.slice(1));
        response.writeHead(status, status === 302 ? { location: "/200" } : {}).end("words of the receiver's own");
      });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    port = (server.address() as AddressInfo).port;
  });
  beforeEach(() => void (got.length = 0));
  afterAll(() => new Promise((done) => server.close(done)));

  /** Calls the test's own server, without the encryption it has no certificate for. */
  const request = ((url: URL, options: http.RequestOptions, answer: (response: http.IncomingMessage) => void) => http.request(new URL(url.href.replace("https:", "http:")), options, answer)) as unknown as typeof https.request;
  const here = (path: string) => ({ url: `https://localhost:${port}${path}`, secret });
  const letIn = publicLookup(() => true);
  const send = noticeSender({ now: () => 1_700_000_000_000, request, lookup: letIn });

  it("is signed as Standard Webhooks describes", async () => {
    expect(await send(here("/200"), "msg_gen_1", notice)).toEqual({ sent: true });
    const [{ headers, body }] = got as [(typeof got)[number]];
    expect(JSON.parse(body)).toEqual(notice);
    expect(headers).toMatchObject({ "webhook-id": "msg_gen_1", "webhook-timestamp": "1700000000", "webhook-signature": signature(KEY, "msg_gen_1", 1_700_000_000, body) });
  });

  it("says why it didn't arrive, less what the receiver said, and follows it nowhere", async () => {
    expect(await send(here("/500"), "msg_1", notice)).toEqual({ sent: false, problem: "the server answered 500" });
    expect(await send(here("/302"), "msg_1", notice)).toEqual({ sent: false, problem: "the server sent it on to another address, which isn't followed" });
    expect(got.map(({ url }) => url)).toEqual(["/500", "/302"]);
    expect(await send({ url: "https://localhost:1/", secret }, "msg_1", notice)).toEqual({ sent: false, problem: "the server couldn't be reached" });
  });

  it("never reaches this machine or its network, by a name or a number", async () => {
    const guarded = noticeSender({ request });
    expect(await guarded(here("/200"), "msg_1", notice)).toEqual({ sent: false, problem: "the address isn't on the public internet" });
    for (const url of [`https://127.0.0.1:${port}/200`, `https://[::1]:${port}/200`, `http://localhost:${port}/200`]) expect(await guarded({ url, secret }, "msg_1", notice)).toEqual({ sent: false, problem: "the address can't be used" });
    expect(got).toEqual([]);
  });

  it("isn't sent to a name with one public address and one private", async () => {
    const named = (...addresses: string[]) => {
      const ask = ((_name: string, _options: unknown, answer: (error: null, found: Array<{ address: string; family: number }>) => void) => answer(null, addresses.map((address) => ({ address, family: 4 })))) as unknown as typeof lookup;
      return new Promise((done) => publicLookup(isPublicAddress, ask)("api.example.com", { all: true }, (error, found) => done(error?.message ?? found)));
    };
    expect(await named("8.8.8.8", "10.0.0.1")).toBe("not a public address");
    expect(await named()).toBe("not a public address");
    expect(await named("8.8.8.8", "9.9.9.9")).toHaveLength(2);
  });
});

describe.each<[string, () => Promise<{ store: KeyNoticeStore; kept: () => Promise<string>; close: () => Promise<void> }>]>([
  ["Postgres", async () => {
    const { db, close } = await testDatabase();
    return { store: postgresKeyNoticeStore(db, "a-secret"), kept: async () => JSON.stringify(await db.select().from(schema.apiKeyNotices)), close };
  }],
  ["memory", async () => ({ store: memoryKeyNoticeStore(), kept: async () => "", close: async () => undefined })],
])("addresses over %s", (_kind, open) => {
  let opened: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    opened = await open();
  });
  afterAll(() => opened.close());

  it("keep one a key, sealed, with how the last notice went", async () => {
    const { store, kept } = opened;
    const address = { keyId: "key_1", accountId: "shared-key-1", url: "https://api.example.com/hooks/private", secret };
    await store.put(address, "api.example.com");
    expect(await store.addresses()).toEqual([address]);
    expect(await kept()).not.toMatch(/private|whsec_/);
    expect([await store.has("shared-key-1"), await store.has("shared-key-2")]).toEqual([true, false]);
    const [early, late] = ["2026-12-25T12:00:00.000Z", "2026-12-25T12:01:00.000Z"];
    await store.noted("key_1", early, "the server answered 500");
    expect(await store.states()).toEqual({ key_1: { host: "api.example.com", last_at: early, problem: "the server answered 500" } });
    expect((await Promise.all([1, 2].map(() => store.claimTest("key_1", early, "2026-12-25T11:59:50.000Z")))).filter(Boolean)).toHaveLength(1);
    expect(await store.claimTest("key_1", late, "2026-12-25T12:00:50.000Z")).toEqual(address);
    // Another address starts afresh.
    await store.put({ ...address, url: "https://new.example.com/" }, "new.example.com");
    expect(await store.states()).toEqual({ key_1: { host: "new.example.com", last_at: null, problem: null } });
    await store.remove("key_1");
    expect([await store.addresses(), await store.states(), await store.claimTest("key_1", late, early)]).toEqual([[], {}, null]);
  });
});

describe("stopping a key's notices", () => {
  it("drops what its app was still to be told, and nobody else's", async () => {
    const { db, close } = await testDatabase();
    const store = postgresKeyNoticeStore(db, "a-secret");
    const at = new Date("2026-12-25T12:00:00.000Z");
    const row = (id: string, userId: string) => ({ id, userId, app: "livepeer/text-to-image", submission: {}, profile: "text-to-image", request: {}, inputs: [], state: "succeeded" as const, createdAt: at, endedAt: at, noticeAt: at });
    await db.insert(schema.generations).values([row("gen_1", "shared-key-1"), row("gen_2", "shared-key-2")]);
    const waiting = async () => (await db.select().from(schema.generations)).filter(({ noticeAt }) => noticeAt).map(({ id }) => id).sort();
    const address = { keyId: "key_1", accountId: "shared-key-1", url: "https://api.example.com/", secret };
    await store.put(address, "api.example.com");
    // Another address is told what the first wasn't.
    await store.put({ ...address, url: "https://new.example.com/" }, "new.example.com");
    expect(await waiting()).toEqual(["gen_1", "gen_2"]);
    await store.remove("key_1");
    expect(await waiting()).toEqual(["gen_2"]);
    await close();
  });
});
