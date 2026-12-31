import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyDatabase, useTestDatabase } from "../data/testing";
import { askForUpdate, callOffUpdate, hear, helperThere, isHelper, lastUpdate, updating } from "./install";

const TOKEN = "t".repeat(43);
useTestDatabase();
beforeEach(async () => {
  await emptyDatabase();
  vi.stubEnv("LIVEPEER_BUNDLE", "1");
  vi.stubEnv("UPDATES_HELPER", "1");
  vi.stubEnv("UPDATES_TOKEN", TOKEN);
});
afterEach(() => vi.unstubAllEnvs());

const none = async () => 0;
const at = async () => (await lastUpdate())?.state;
const soon = async () => undefined;

describe("an update an owner asked for", () => {
  it("is handed to the helper once", async () => {
    expect(await helperThere()).toBe(false);
    expect(await hear({ step: "waiting" }, none)).toEqual({ install: null });
    expect(await helperThere()).toBe(true);
    await askForUpdate("0.2.0");
    expect(await hear({ step: "waiting" }, none)).toEqual({ install: "0.2.0" });
    expect(await hear({ step: "waiting" }, none)).toEqual({ install: null });
    // Asked for again while it is under way, it is the same one.
    expect(await askForUpdate("0.3.0")).toMatchObject({ version: "0.2.0", state: "building" });
  });

  it("waits while anything is being made, with the door open", async () => {
    await askForUpdate("0.2.0");
    expect(await hear({ step: "ready", version: "0.2.0" }, async () => 2, soon)).toEqual({ go: false, making: 2 });
    expect(await lastUpdate()).toMatchObject({ state: "waiting", making: 2 });
    expect(await updating()).toBe(false);
  });

  it("shuts the door before it counts for the last time, and opens it for one that slipped in", async () => {
    await askForUpdate("0.2.0");
    const shut: boolean[] = [];
    const slippedIn = [0, 1];
    const count = async () => (shut.push(await updating()), slippedIn.shift() ?? 0);
    expect(await hear({ step: "ready", version: "0.2.0" }, count, soon)).toEqual({ go: false, making: 1 });
    expect(shut).toEqual([false, true]);
    expect(await updating()).toBe(false);
    expect(await hear({ step: "ready", version: "0.2.0" }, none, soon)).toEqual({ go: true, making: 0 });
    expect(await updating()).toBe(true);
    await hear({ step: "done", version: "0.2.0" }, none);
    expect(await updating()).toBe(false);
    expect(await at()).toBe("done");
  });

  it("can be called off until it goes in", async () => {
    await askForUpdate("0.2.0");
    expect(await callOffUpdate()).toMatchObject({ state: "cancelled" });
    // The helper was building it, and is told at its next word.
    await hear({ step: "building", version: "0.2.0" }, none);
    expect(await hear({ step: "ready", version: "0.2.0" }, none, soon)).toEqual({ cancelled: true });
    expect(await at()).toBeUndefined();

    await askForUpdate("0.2.0");
    await hear({ step: "ready", version: "0.2.0" }, none, soon);
    expect(await callOffUpdate()).toBeNull();
  });

  it("opens the door again when it is called off in the moment it was shut", async () => {
    await askForUpdate("0.2.0");
    const calledOff = async () => void (await callOffUpdate());
    expect(await hear({ step: "ready", version: "0.2.0" }, none, calledOff)).toEqual({ cancelled: true });
    expect(await updating()).toBe(false);
  });

  it("says why it went back, and opens the door", async () => {
    await askForUpdate("0.2.0");
    await hear({ step: "ready", version: "0.2.0" }, none, soon);
    await hear({ step: "went_back", version: "0.2.0", why: "engine didn't start" }, none);
    expect(await lastUpdate()).toMatchObject({ state: "went_back", why: "engine didn't start" });
    expect(await updating()).toBe(false);
  });

  it("says so when the helper never starts it", async () => {
    await askForUpdate("0.2.0");
    vi.useFakeTimers({ now: Date.now() + 4 * 60_000, toFake: ["Date"] });
    try {
      expect(await at()).toBe("failed");
      expect(await hear({ step: "waiting" }, none)).toEqual({ install: null });
    } finally {
      vi.useRealTimers();
    }
  });
});

it("hears only what can read the server's own settings", () => {
  expect(isHelper(`Bearer ${TOKEN}`)).toBe(true);
  for (const wrong of [null, "", "Bearer ", TOKEN, `Bearer ${TOKEN}x`]) expect(isHelper(wrong)).toBe(false);
  vi.stubEnv("UPDATES_TOKEN", "");
  expect(isHelper("Bearer ")).toBe(false);
});
