import { describe, expect, it, vi } from "vitest";

import { createApiKeys, memoryApiKeyStore } from "./api-keys";
import { createKeyNotices, memoryKeyNoticeStore, noticeAddress, type SendNotice } from "./key-notices";
import { createOperatorClient } from "./operator";
import { createMockProvider } from "./provider/mock";

const KEY = { id: "key_1", account_id: "shared-key-1" };

function noticesOver(send: SendNotice = async () => ({ sent: true })) {
  let time = Date.parse("2026-12-25T12:00:00Z");
  const store = memoryKeyNoticeStore();
  const sent = vi.fn(send);
  return { store, sent, notices: createKeyNotices({ store, send: sent, now: () => time }), wait: (ms: number) => (time += ms) };
}

describe("an address for notices", () => {
  it("is an https address with a name, and nothing secret in front of it", () => {
    expect(noticeAddress(" https://api.example.com:8443/done?team=1#x ")).toMatchObject({ ok: true, url: { href: "https://api.example.com:8443/done?team=1" } });
    // The numbers are all this computer or its network, however they are written.
    for (const address of ["", "api.example.com", "http://api.example.com", "ftp://api.example.com", "https://me:secret@api.example.com", "https://127.0.0.1", "https://2130706433", "https://0x7f.1", "https://[::1]/", "https://8.8.8.8", `https://api.example.com/${"a".repeat(2000)}`]) {
      expect([address, noticeAddress(address).ok]).toEqual([address, false]);
    }
  });

  it("is shown by its host alone, with a secret that is given once", async () => {
    const { notices, store } = noticesOver();
    const { state, secret } = await notices.set(KEY, "https://api.example.com/hooks/very-secret");
    expect(state).toEqual({ host: "api.example.com", last_at: null, problem: null });
    expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
    expect(JSON.stringify(await notices.states())).not.toMatch(/very-secret|whsec_/);
    expect(await store.addresses()).toEqual([{ keyId: "key_1", accountId: "shared-key-1", url: "https://api.example.com/hooks/very-secret", secret }]);
    // Another address has another secret, so whoever had the first can't sign for the second.
    expect((await notices.set(KEY, "https://api.example.com/other")).secret).not.toBe(secret);
    await expect(notices.set(KEY, "http://api.example.com")).rejects.toMatchObject({ code: "address" });
  });

  it("can be sent a test, not over and over, and says why one didn't arrive", async () => {
    const { notices, sent, wait } = noticesOver(async () => ({ sent: false, problem: "the server answered 500" }));
    expect(await notices.test("key_1")).toEqual({ sent: false, problem: "the key has no address" });
    expect(sent).not.toHaveBeenCalled();
    await notices.set(KEY, "https://api.example.com/done");
    expect(await notices.test("key_1")).toEqual({ sent: false, problem: "the server answered 500" });
    expect(sent.mock.calls[0]?.[2]).toMatchObject({ type: "test", data: null });
    expect((await notices.states()).key_1).toMatchObject({ problem: "the server answered 500", last_at: "2026-12-25T12:00:00.000Z" });
    expect(await notices.test("key_1")).toEqual({ sent: false, problem: "one was sent a moment ago" });
    expect(sent).toHaveBeenCalledTimes(1);
    wait(11_000);
    await notices.test("key_1");
    expect(sent).toHaveBeenCalledTimes(2);
  });
});

describe("the operator's client", () => {
  it("gives an address to a shared key at work and to nothing else, and forgets it with the key", async () => {
    const client = createOperatorClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing: { creditsPerUsd: 100, default: 1 } });
    expect((await client.setKeyNotices("key_none", "https://api.example.com")).data).toBeNull();
    expect((await client.setKeyNotices("key_nightly", "https://api.example.com")).data?.state.host).toBe("api.example.com");
    expect((await client.testKeyNotices("key_nightly")).data).toEqual({ sent: true });
    expect(Object.keys((await client.listKeyNotices()).data)).toEqual(["key_nightly"]);
    await client.revokeSharedApiKey("key_nightly");
    expect((await client.listKeyNotices()).data).toEqual({});
    expect((await client.setKeyNotices("key_nightly", "https://api.example.com")).data).toBeNull();
  });

  it("has none to give on an instance that can't make shared keys", async () => {
    const client = createOperatorClient({ provider: createMockProvider(), env: {}, pricing: { creditsPerUsd: 100, default: 1 }, apiKeys: createApiKeys({ store: memoryApiKeyStore(), hash: (token) => token }), keyNotices: noticesOver().notices });
    expect((await client.setKeyNotices("key_1", "https://api.example.com")).data).toBeNull();
  });
});
