import { createPreferences, memoryPreferenceStore, type PreferenceStore } from "@livepeer/api-client";
import { schema } from "@livepeer/db";
import { testDatabase } from "@livepeer/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postgresPreferenceStore } from "./postgres";

const AT = "2026-12-05T14:00:00.000Z";

/** Both implementations, opened the same way, so one set of tests holds them to one contract. */
interface Opened {
  store: PreferenceStore;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

const implementations: Array<[string, () => Promise<Opened>]> = [
  [
    "Postgres",
    async () => {
      const { db, close } = await testDatabase();
      return { store: postgresPreferenceStore(db), reset: async () => void (await db.delete(schema.preferences)), close };
    },
  ],
  [
    "memory",
    async () => {
      let store = memoryPreferenceStore();
      // The same object throughout, over a store that is new for each test.
      const facade = new Proxy({} as PreferenceStore, { get: (_target, name) => Reflect.get(store, name) });
      return { store: facade, reset: async () => void (store = memoryPreferenceStore()), close: async () => undefined };
    },
  ],
];

describe.each(implementations)("the preference store over %s", (_name, open) => {
  let opened: Opened;
  beforeAll(async () => {
    opened = await open();
  });
  beforeEach(() => opened.reset());
  afterAll(() => opened.close());

  it("has nothing for someone who has changed nothing", async () => {
    expect(await opened.store.read("usr_adam")).toBeNull();
  });

  it("keeps only what was changed, and lays a later change over it without touching the rest", async () => {
    expect(await opened.store.merge("usr_adam", { defaultAspect: "9:16" }, AT)).toEqual({ defaultAspect: "9:16" });
    expect(await opened.store.merge("usr_adam", { enterSends: false }, AT)).toEqual({ defaultAspect: "9:16", enterSends: false });
    expect(await opened.store.merge("usr_adam", { defaultAspect: "1:1", ageConfirmedAt: null }, AT)).toEqual({ defaultAspect: "1:1", enterSends: false, ageConfirmedAt: null });
    expect(await opened.store.read("usr_adam")).toEqual({ defaultAspect: "1:1", enterSends: false, ageConfirmedAt: null });
  });

  it("keeps both when two devices change different settings at the same moment", async () => {
    await Promise.all([opened.store.merge("usr_adam", { defaultDuration: 10 }, AT), opened.store.merge("usr_adam", { enterSends: false }, AT), opened.store.merge("usr_adam", { confirmBeforeSpending: false }, AT)]);
    expect(await opened.store.read("usr_adam")).toEqual({ defaultDuration: 10, enterSends: false, confirmBeforeSpending: false });
  });

  it("keeps each person's apart, and forgets one person's without touching another's", async () => {
    await opened.store.merge("usr_adam", { enterSends: false }, AT);
    await opened.store.merge("usr_ines", { defaultDuration: 15 }, AT);
    await opened.store.forget("usr_adam");
    await opened.store.forget("usr_nobody");
    expect(await opened.store.read("usr_adam")).toBeNull();
    expect(await opened.store.read("usr_ines")).toEqual({ defaultDuration: 15 });
  });

  it("holds the rules the same way whichever store is under them", async () => {
    let clock = Date.parse(AT);
    const kept = createPreferences({ store: opened.store, now: () => new Date(clock) });
    expect(await kept.get("usr_adam")).toEqual({ ageConfirmed: false, adultContent: false, confirmBeforeSpending: true, enterSends: true, defaultAspect: "16:9", defaultDuration: 5, memory: true, makeMemories: true });
    await expect(kept.update("usr_adam", { adultContent: true })).rejects.toMatchObject({ name: "PreferenceRefused", field: "adultContent" });
    expect(await kept.update("usr_adam", { ageConfirmed: true, adultContent: true, defaultDuration: 10 })).toMatchObject({ ageConfirmed: true, adultContent: true, defaultDuration: 10 });
    // When the age was confirmed is the record, and confirming again doesn't move it.
    clock += 60_000;
    await kept.update("usr_adam", { ageConfirmed: true });
    expect(await opened.store.read("usr_adam")).toMatchObject({ ageConfirmedAt: AT });
    // Withdrawing it switches adult content off, and it stays off until an age is confirmed again.
    expect(await kept.update("usr_adam", { ageConfirmed: false })).toMatchObject({ ageConfirmed: false, adultContent: false, defaultDuration: 10 });
    await expect(kept.update("usr_adam", { adultContent: true })).rejects.toMatchObject({ field: "adultContent" });
    await kept.forget("usr_adam");
    expect(await kept.get("usr_adam")).toMatchObject({ ageConfirmed: false, defaultDuration: 5 });
  });
});
