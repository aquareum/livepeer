import { memoryApiKeyStore, type ApiKeyRecord, type ApiKeyStore } from "@livepeer/api-client";
import { schema } from "@livepeer/db";
import { testDatabase } from "@livepeer/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postgresApiKeyStore } from "./postgres";

const T0 = Date.parse("2026-12-04T09:00:00Z");
const at = (ms: number) => new Date(T0 + ms).toISOString();
const HOUR = 60 * 60 * 1000;

const key = (extra: Partial<ApiKeyRecord> = {}): ApiKeyRecord => ({ id: "key_1", userId: "usr_adam", workspaceId: null, label: "CLI", prefix: "lpi_AbCd", tokenHash: "hash-1", createdAt: at(0), lastUsedAt: null, revokedAt: null, revokedBy: null, heldAt: null, madeBy: null, limitCredits: null, dailyLimitCredits: null, expiresAt: null, models: null, previousHash: null, previousUntil: null, replacedAt: null, firstCall: null, ...extra });

/** Both implementations, opened the same way, so one set of tests holds them to one contract. */
interface Opened {
  store: ApiKeyStore;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

const implementations: Array<[string, () => Promise<Opened>]> = [
  [
    "Postgres",
    async () => {
      const { db, close } = await testDatabase();
      return { store: postgresApiKeyStore(db), reset: async () => void (await db.delete(schema.apiKeys)), close };
    },
  ],
  [
    "memory",
    async () => {
      let store = memoryApiKeyStore();
      // The same object throughout, over a store that is new for each test.
      const facade = new Proxy({} as ApiKeyStore, { get: (_target, name) => Reflect.get(store, name) });
      return { store: facade, reset: async () => void (store = memoryApiKeyStore()), close: async () => undefined };
    },
  ],
];

describe.each(implementations)("the API key store over %s", (_name, open) => {
  let opened: Opened;
  beforeAll(async () => {
    opened = await open();
  });
  beforeEach(() => opened.reset());
  afterAll(() => opened.close());

  it("finds a key by its hash and gives it back as it was kept", async () => {
    await opened.store.insert(key());
    expect(await opened.store.findByHash("hash-1")).toEqual(key());
    expect(await opened.store.findByHash("hash-2")).toBeNull();
  });

  it("keeps a key to its limits, a day's and a month's, and counts one reference once", async () => {
    const { store } = opened;
    await store.insert(key({ limitCredits: 100, dailyLimitCredits: 50 }));
    const month = at(-2 * 24 * HOUR);
    const day = at(-HOUR);
    const reserve = (ref: string, credits: number, when = 0) => store.reserve({ id: "key_1", ref, credits, month, day, at: at(when) });
    expect(await reserve("yesterday", 45, -3 * HOUR)).toEqual({ room: true, added: true });
    expect(await reserve("one", 40)).toEqual({ room: true, added: true });
    expect(await reserve("two", 11)).toEqual({ room: false, period: "day", limit: 50, left: 10 });
    // A limit from outside holds where it is the lower, and never raises the key's own.
    expect(await store.reserve({ id: "key_1", ref: "ruled", credits: 1, month, day, at: at(0), most: 85 })).toEqual({ room: false, period: "month", limit: 85, left: 0 });
    expect(await store.reserve({ id: "key_1", ref: "ruled", credits: 60, month, day, at: at(0), most: 500 })).toMatchObject({ room: false, period: "month", limit: 100 });
    expect(await reserve("three", 60)).toEqual({ room: false, period: "month", limit: 100, left: 15 });
    await store.count({ id: "key_1", ref: "one", generationId: "gen_1", credits: 40, at: at(0) });
    expect([await reserve("one", 40), await store.counted("key_1", "one"), await store.counted("key_1", "yesterday")]).toEqual([{ room: true, added: false }, true, false]);
    await store.settle("key_1", "gen_1", 12.5);
    await store.release("key_1", "yesterday");
    expect((await store.spentSince(["key_1"], month)).get("key_1")).toBe(12.5);
    expect(await store.reserve({ id: "key_none", ref: "x", credits: 1, month, day, at: at(0) })).toMatchObject({ room: false });
  });

  it("changes the limits of a person's own key, and of no revoked one", async () => {
    const { store } = opened;
    await store.insert(key({ limitCredits: 100 }));
    expect(await store.change({ id: "key_1", userId: "usr_sam", change: { limitCredits: null } })).toBeNull();
    expect(await store.change({ id: "key_1", userId: "usr_adam", change: { dailyLimitCredits: 20 } })).toMatchObject({ limitCredits: 100, dailyLimitCredits: 20 });
    await store.revoke("key_1", { at: at(0), by: "owner" });
    expect(await store.change({ id: "key_1", userId: "usr_adam", change: { limitCredits: null } })).toBeNull();
  });

  it("keeps when a key ends and what it may run, and changes only what it is given", async () => {
    const { store } = opened;
    await store.insert(key({ limitCredits: 100, expiresAt: at(HOUR), models: ["flux", "veo-3"] }));
    expect(await store.findByHash("hash-1")).toMatchObject({ expiresAt: at(HOUR), models: ["flux", "veo-3"] });
    expect(await store.change({ id: "key_1", userId: "usr_adam", change: { models: null } })).toMatchObject({ limitCredits: 100, expiresAt: at(HOUR), models: null });
    expect(await store.change({ id: "key_1", userId: "usr_adam", change: { expiresAt: null } })).toMatchObject({ expiresAt: null, models: null });
    expect(await store.change({ id: "key_1", userId: "usr_adam", change: {} })).toMatchObject({ limitCredits: 100 });
  });

  it("puts a new hash in a key's place, and finds it by the old one only while that is kept", async () => {
    const { store } = opened;
    await store.insert(key());
    const replace = (tokenHash: string, until: string | null, userId = "usr_adam") => store.replace({ id: "key_1", userId, prefix: "lpi_New1", tokenHash, until, at: at(5) });
    expect(await replace("hash-2", null, "usr_sam")).toBeNull();
    expect(await replace("hash-2", at(HOUR))).toMatchObject({ prefix: "lpi_New1", tokenHash: "hash-2", previousHash: "hash-1", previousUntil: at(HOUR), replacedAt: at(5) });
    expect((await store.findByHash("hash-1"))?.id).toBe("key_1");
    expect((await store.findByHash("hash-2"))?.id).toBe("key_1");
    expect(await replace("hash-3", null)).toMatchObject({ previousHash: null, previousUntil: null });
    expect([await store.findByHash("hash-1"), await store.findByHash("hash-2")]).toEqual([null, null]);
    await store.revoke("key_1", { at: at(0), by: "owner" });
    expect(await replace("hash-4", null)).toBeNull();
  });

  it("never keeps two keys under one hash", async () => {
    await opened.store.insert(key());
    if (_name === "Postgres") await expect(opened.store.insert(key({ id: "key_2" }))).rejects.toThrow();
  });

  it("lists a person's own keys newest first, and everyone's for the operator", async () => {
    await opened.store.insert(key());
    await opened.store.insert(key({ id: "key_2", tokenHash: "hash-2", createdAt: at(2000) }));
    await opened.store.insert(key({ id: "key_3", tokenHash: "hash-3", userId: "usr_sam", createdAt: at(1000) }));
    await opened.store.insert(key({ id: "key_4", tokenHash: "hash-4", workspaceId: "wsp_northlight", createdAt: at(3000) }));
    expect((await opened.store.listForUser("usr_adam")).map((row) => row.id)).toEqual(["key_4", "key_2", "key_1"]);
    expect((await opened.store.listAll(10)).map((row) => row.id)).toEqual(["key_4", "key_2", "key_3", "key_1"]);
    expect(await opened.store.listAll(2)).toHaveLength(2);
  });

  it("keeps a shared key apart from everyone's own, and forgets who made it and not the key", async () => {
    await opened.store.insert(key());
    const shared = key({ id: "key_2", tokenHash: "hash-2", userId: "shared-key-1", madeBy: "usr_adam" });
    await opened.store.insert(shared);
    expect((await opened.store.listAll(10)).map((row) => row.id)).toEqual(["key_1"]);
    expect(await opened.store.listShared(10)).toEqual([shared]);
    expect(await opened.store.findShared("key_2")).toEqual(shared);
    expect(await opened.store.findShared("key_1")).toBeNull();
    expect(await opened.store.deleteUser("usr_adam")).toBe(1);
    expect(await opened.store.listShared(10)).toEqual([{ ...shared, madeBy: null }]);
  });

  it("writes a last-used time only when the one it has is old enough", async () => {
    await opened.store.insert(key());
    await opened.store.touch("key_1", at(1000), at(1000 - HOUR));
    expect((await opened.store.findByHash("hash-1"))?.lastUsedAt).toBe(at(1000));
    // Another request a moment later lost the race: it writes nothing.
    await opened.store.touch("key_1", at(2000), at(2000 - HOUR));
    expect((await opened.store.findByHash("hash-1"))?.lastUsedAt).toBe(at(1000));
    await opened.store.touch("key_1", at(2 * HOUR), at(HOUR));
    expect((await opened.store.findByHash("hash-1"))?.lastUsedAt).toBe(at(2 * HOUR));
  });

  it("keeps what a key was first used for, and lets only what says more take its place", async () => {
    const call = (app: string | null, refused: string | null = null) => ({ at: at(1000), app, credits_charged: app && !refused ? 12 : null, refused });
    const noted = async () => (await opened.store.findByHash("hash-1"))?.firstCall;
    await opened.store.insert(key());
    expect(await noted()).toBeNull();
    for (const [next, kept] of [[call(null), call(null)], [call("flux", "No."), call("flux", "No.")], [call(null), call("flux", "No.")], [call("veo"), call("veo")], [call("flux", "No."), call("veo")], [call("flux"), call("veo")]] as const) {
      await opened.store.noteFirstCall("key_1", next);
      expect(await noted()).toEqual(kept);
    }
  });

  it("revokes once, for its owner or for anyone when no owner is named", async () => {
    await opened.store.insert(key());
    await opened.store.insert(key({ id: "key_2", tokenHash: "hash-2" }));
    expect(await opened.store.revoke("key_1", { at: at(1000), by: "owner", userId: "usr_sam" })).toBeNull();
    expect(await opened.store.revoke("key_1", { at: at(1000), by: "owner", userId: "usr_adam" })).toMatchObject({ revokedAt: at(1000), revokedBy: "owner" });
    // A second word leaves the first standing.
    expect(await opened.store.revoke("key_1", { at: at(5000), by: "operator" })).toMatchObject({ revokedAt: at(1000), revokedBy: "owner" });
    expect(await opened.store.revoke("key_2", { at: at(2000), by: "operator" })).toMatchObject({ revokedAt: at(2000), revokedBy: "operator" });
    expect(await opened.store.revoke("key_9", { at: at(2000), by: "operator" })).toBeNull();
    expect(await opened.store.countActive("usr_adam")).toBe(0);
  });

  it("counts, holds and releases the keys that aren't revoked", async () => {
    await opened.store.insert(key());
    await opened.store.insert(key({ id: "key_2", tokenHash: "hash-2", revokedAt: at(0), revokedBy: "owner" }));
    await opened.store.insert(key({ id: "key_3", tokenHash: "hash-3", userId: "usr_sam" }));
    expect(await opened.store.countActive("usr_adam")).toBe(1);

    expect(await opened.store.setHeld("usr_adam", at(1000))).toBe(1);
    expect((await opened.store.findByHash("hash-1"))?.heldAt).toBe(at(1000));
    expect((await opened.store.findByHash("hash-2"))?.heldAt).toBeNull();
    expect((await opened.store.findByHash("hash-3"))?.heldAt).toBeNull();
    // A held key still counts against the limit.
    expect(await opened.store.countActive("usr_adam")).toBe(1);

    expect(await opened.store.setHeld("usr_adam", null)).toBe(1);
    expect((await opened.store.findByHash("hash-1"))?.heldAt).toBeNull();
  });

  it("deletes every key of one person", async () => {
    await opened.store.insert(key());
    await opened.store.insert(key({ id: "key_2", tokenHash: "hash-2", revokedAt: at(0), revokedBy: "owner" }));
    await opened.store.insert(key({ id: "key_3", tokenHash: "hash-3", userId: "usr_sam" }));
    expect(await opened.store.deleteUser("usr_adam")).toBe(2);
    expect((await opened.store.listAll(10)).map((row) => row.id)).toEqual(["key_3"]);
  });
});
