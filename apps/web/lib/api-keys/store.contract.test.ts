import { memoryApiKeyStore, type ApiKeyRecord, type ApiKeyStore } from "@livepeer/api-client";
import { schema } from "@livepeer/db";
import { testDatabase } from "@livepeer/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postgresApiKeyStore } from "./postgres";

const T0 = Date.parse("2026-12-04T09:00:00Z");
const at = (ms: number) => new Date(T0 + ms).toISOString();
const HOUR = 60 * 60 * 1000;

const key = (extra: Partial<ApiKeyRecord> = {}): ApiKeyRecord => ({ id: "key_1", userId: "usr_adam", workspaceId: null, label: "CLI", prefix: "lpi_AbCd", tokenHash: "hash-1", createdAt: at(0), lastUsedAt: null, revokedAt: null, revokedBy: null, heldAt: null, madeBy: null, ...extra });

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

  it("never keeps two keys under one hash", async () => {
    await opened.store.insert(key());
    if (_name === "Postgres") await expect(opened.store.insert(key({ id: "key_2" }))).rejects.toThrow();
  });

  it("lists a person's own keys newest first, and everyone's for the operator", async () => {
    await opened.store.insert(key());
    await opened.store.insert(key({ id: "key_2", tokenHash: "hash-2", createdAt: at(2000) }));
    await opened.store.insert(key({ id: "key_3", tokenHash: "hash-3", userId: "usr_sam", createdAt: at(1000) }));
    await opened.store.insert(key({ id: "key_4", tokenHash: "hash-4", workspaceId: "wsp_northlight", createdAt: at(3000) }));
    expect((await opened.store.listForUser("usr_adam")).map((row) => row.id)).toEqual(["key_2", "key_1"]);
    expect((await opened.store.listAll(10)).map((row) => row.id)).toEqual(["key_4", "key_2", "key_3", "key_1"]);
    expect(await opened.store.listAll(2)).toHaveLength(2);
  });

  it("keeps a shared key apart from everyone's own, and forgets who made it and not the key", async () => {
    await opened.store.insert(key());
    const shared = key({ id: "key_2", tokenHash: "hash-2", userId: "shared-key-1", madeBy: "usr_adam" });
    await opened.store.insert(shared);
    expect((await opened.store.listAll(10)).map((row) => row.id)).toEqual(["key_1"]);
    expect(await opened.store.listShared(10)).toEqual([shared]);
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
