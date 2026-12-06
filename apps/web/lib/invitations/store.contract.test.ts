import { memoryPersonInvitationStore, type PersonInvitationRecord, type PersonInvitationStore } from "@livepeer/api-client";
import { schema } from "@livepeer/db";
import { testDatabase } from "@livepeer/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postgresPersonInvitationStore } from "./postgres";

const T0 = Date.parse("2026-12-05T09:00:00Z");
const at = (ms: number) => new Date(T0 + ms).toISOString();
const HOUR = 60 * 60 * 1000;

const invitation = (extra: Partial<PersonInvitationRecord> = {}): PersonInvitationRecord => ({ id: "pinv_1", label: "December beta", tokenHash: "hash-1", maxUses: 2, used: 0, invitedBy: "usr_sam", createdAt: at(0), expiresAt: T0 + 24 * HOUR, revokedAt: null, ...extra });

/** Both implementations, opened the same way, so one set of tests holds them to one contract. */
interface Opened {
  store: PersonInvitationStore;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

const implementations: Array<[string, () => Promise<Opened>]> = [
  [
    "Postgres",
    async () => {
      const { db, close } = await testDatabase();
      return {
        store: postgresPersonInvitationStore(db),
        reset: async () => {
          await db.delete(schema.personInvitationJoins);
          await db.delete(schema.personInvitations);
        },
        close,
      };
    },
  ],
  [
    "memory",
    async () => {
      let store = memoryPersonInvitationStore();
      // The same object throughout, over a store that is new for each test.
      const facade = new Proxy({} as PersonInvitationStore, { get: (_target, name) => Reflect.get(store, name) });
      return { store: facade, reset: async () => void (store = memoryPersonInvitationStore()), close: async () => undefined };
    },
  ],
];

describe.each(implementations)("the invitation store over %s", (name, open) => {
  let opened: Opened;
  beforeAll(async () => {
    opened = await open();
  });
  beforeEach(() => opened.reset());
  afterAll(() => opened.close());

  it("finds an invitation by its hash and gives it back as it was kept", async () => {
    await opened.store.insert(invitation());
    expect(await opened.store.findByHash("hash-1")).toEqual(invitation());
    expect(await opened.store.findByHash("hash-2")).toBeNull();
  });

  it("never keeps two invitations under one hash", async () => {
    await opened.store.insert(invitation());
    if (name === "Postgres") await expect(opened.store.insert(invitation({ id: "pinv_2" }))).rejects.toThrow();
  });

  it("lists the newest first, up to the limit", async () => {
    await opened.store.insert(invitation());
    await opened.store.insert(invitation({ id: "pinv_2", tokenHash: "hash-2", createdAt: at(HOUR) }));
    await opened.store.insert(invitation({ id: "pinv_3", tokenHash: "hash-3", createdAt: at(2 * HOUR) }));
    expect((await opened.store.list(10)).map((row) => row.id)).toEqual(["pinv_3", "pinv_2", "pinv_1"]);
    expect((await opened.store.list(2)).map((row) => row.id)).toEqual(["pinv_3", "pinv_2"]);
  });

  it("takes a place for each new person, once, and writes down who", async () => {
    await opened.store.insert(invitation());
    expect(await opened.store.redeem("pinv_1", "usr_ola", T0 + HOUR)).toBe("joined");
    expect(await opened.store.redeem("pinv_1", "usr_ola", T0 + 2 * HOUR)).toBe("already");
    expect((await opened.store.findByHash("hash-1"))!.used).toBe(1);
    expect(await opened.store.redeem("pinv_1", "usr_ben", T0 + 3 * HOUR)).toBe("joined");
    expect(await opened.store.redeem("pinv_1", "usr_cy", T0 + 4 * HOUR)).toBe("refused");
    // Full, and Ola came through it, so she is still answered.
    expect(await opened.store.redeem("pinv_1", "usr_ola", T0 + 5 * HOUR)).toBe("already");
    expect((await opened.store.findByHash("hash-1"))!.used).toBe(2);
    expect(await opened.store.joins(["pinv_1"])).toEqual([
      { invitationId: "pinv_1", userId: "usr_ben", joinedAt: at(3 * HOUR) },
      { invitationId: "pinv_1", userId: "usr_ola", joinedAt: at(HOUR) },
    ]);
    expect(await opened.store.joins([])).toEqual([]);
    expect(await opened.store.joins(["pinv_other"])).toEqual([]);
  });

  it("gives the last place to one of many people asking at once", async () => {
    await opened.store.insert(invitation({ maxUses: 3 }));
    const answers = await Promise.all(Array.from({ length: 12 }, (_unused, index) => opened.store.redeem("pinv_1", `usr_${index}`, T0 + HOUR)));
    expect(answers.filter((answer) => answer === "joined")).toHaveLength(3);
    expect(answers.filter((answer) => answer === "refused")).toHaveLength(9);
    expect((await opened.store.findByHash("hash-1"))!.used).toBe(3);
    expect(await opened.store.joins(["pinv_1"])).toHaveLength(3);
  });

  it("counts one person once when they ask twice at once", async () => {
    await opened.store.insert(invitation({ maxUses: 5 }));
    const answers = await Promise.all([1, 2, 3, 4].map(() => opened.store.redeem("pinv_1", "usr_ola", T0 + HOUR)));
    expect(answers.filter((answer) => answer === "joined")).toHaveLength(1);
    expect(answers.filter((answer) => answer === "already")).toHaveLength(3);
    expect((await opened.store.findByHash("hash-1"))!.used).toBe(1);
  });

  it("gives no place on a link that ran out, was withdrawn or isn't there", async () => {
    await opened.store.insert(invitation());
    expect(await opened.store.redeem("pinv_1", "usr_ola", T0 + 24 * HOUR)).toBe("refused");
    expect(await opened.store.redeem("pinv_nobody", "usr_ola", T0)).toBe("refused");
    expect(await opened.store.revoke("pinv_1", at(HOUR))).toBe(true);
    expect(await opened.store.revoke("pinv_1", at(2 * HOUR))).toBe(false);
    expect(await opened.store.revoke("pinv_nobody", at(HOUR))).toBe(false);
    expect((await opened.store.findByHash("hash-1"))!.revokedAt).toBe(at(HOUR));
    expect(await opened.store.redeem("pinv_1", "usr_ola", T0 + HOUR)).toBe("refused");
    expect((await opened.store.findByHash("hash-1"))!.used).toBe(0);
  });

  it("forgets a person who deletes their account, and leaves their place taken", async () => {
    await opened.store.insert(invitation());
    await opened.store.insert(invitation({ id: "pinv_2", tokenHash: "hash-2" }));
    await opened.store.redeem("pinv_1", "usr_ola", T0);
    await opened.store.redeem("pinv_2", "usr_ola", T0);
    await opened.store.redeem("pinv_1", "usr_ben", T0);
    expect([await opened.store.joined("usr_ola"), await opened.store.joined("usr_cy")]).toEqual([true, false]);
    expect(await opened.store.deleteUser("usr_ola")).toBe(2);
    expect(await opened.store.joined("usr_ola")).toBe(false);
    expect(await opened.store.deleteUser("usr_ola")).toBe(0);
    expect((await opened.store.joins(["pinv_1", "pinv_2"])).map((join) => join.userId)).toEqual(["usr_ben"]);
    expect((await opened.store.findByHash("hash-1"))!.used).toBe(2);
  });
});
