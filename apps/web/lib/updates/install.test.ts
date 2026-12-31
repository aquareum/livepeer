import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyDatabase, useTestDatabase } from "../data/testing";
import { askForUpdate, callOffUpdate, doorNow, hear, helperThere, isHelper, lastUpdate } from "./install";

const TOKEN = "t".repeat(43);
useTestDatabase();
beforeEach(async () => {
  await emptyDatabase();
  vi.stubEnv("LIVEPEER_BUNDLE", "1");
  vi.stubEnv("UPDATES_HELPER", "1");
  vi.stubEnv("UPDATES_TOKEN", TOKEN);
});
afterEach(() => vi.unstubAllEnvs());

const being = (long: number, short = 0) => async () => ({ long, short });
const none = being(0);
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

  it("holds new videos in line from the moment it is ready, so those being made run out", async () => {
    await askForUpdate("0.2.0");
    await hear({ step: "building", version: "0.2.0" }, none);
    expect(await doorNow()).toBe("open");
    const doors: string[] = [];
    const count = async () => (doors.push(await doorNow()), { long: 2, short: 5 });
    expect(await hear({ step: "ready", version: "0.2.0" }, count, soon)).toEqual({ go: false, making: 2 });
    // Held before anything was counted, and answers still come.
    expect(doors).toEqual(["holding"]);
    expect(await doorNow()).toBe("holding");
    expect(await lastUpdate()).toMatchObject({ state: "waiting", making: 2 });
  });

  it("shuts the door before it counts for the last time, and opens it for one that slipped in", async () => {
    await askForUpdate("0.2.0");
    const doors: string[] = [];
    const slippedIn = [0, 1];
    const count = async () => (doors.push(await doorNow()), { long: slippedIn.shift() ?? 0, short: 0 });
    expect(await hear({ step: "ready", version: "0.2.0" }, count, soon)).toEqual({ go: false, making: 1 });
    expect(doors).toEqual(["holding", "closed"]);
    expect(await doorNow()).toBe("holding");
    expect(await hear({ step: "ready", version: "0.2.0" }, none, soon)).toEqual({ go: true, making: 0 });
    expect(await doorNow()).toBe("closed");
    await hear({ step: "done", version: "0.2.0" }, none);
    expect(await doorNow()).toBe("open");
    expect(await at()).toBe("done");
  });

  it("lets answers on their way arrive with the door shut, but not for longer than one can take", async () => {
    await askForUpdate("0.2.0");
    expect(await hear({ step: "ready", version: "0.2.0" }, being(0, 3), soon)).toEqual({ go: false, making: 3 });
    expect(await doorNow()).toBe("closed");
    const start = Date.now();
    vi.useFakeTimers({ now: start, toFake: ["Date"] });
    try {
      for (let minute = 1; minute <= 5; minute++) {
        vi.setSystemTime(start + minute * 50_000);
        expect(await hear({ step: "ready", version: "0.2.0" }, being(0, 1), soon)).toEqual({ go: false, making: 1 });
      }
      vi.setSystemTime(start + 300_000);
      expect((await hear({ step: "ready", version: "0.2.0" }, being(0, 1), soon)).go).toBe(false);
      vi.setSystemTime(start + 345_000);
      expect(await hear({ step: "ready", version: "0.2.0" }, being(0, 1), soon)).toEqual({ go: true, making: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets the line go by itself when the helper falls silent", async () => {
    await askForUpdate("0.2.0");
    await hear({ step: "ready", version: "0.2.0" }, being(1), soon);
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ["Date"] });
    try {
      expect(await doorNow()).toBe("open");
    } finally {
      vi.useRealTimers();
    }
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

  it("is either called off or going in when both happen at once, never told one and doing the other", async () => {
    for (let round = 0; round < 5; round++) {
      await emptyDatabase();
      await askForUpdate("0.2.0", false);
      const [told, off] = await Promise.all([hear({ step: "ready", version: "0.2.0" }, none, soon), callOffUpdate()]);
      expect(off === null).toBe(told.go === true);
      expect(await doorNow()).toBe(told.go ? "closed" : "open");
    }
  });

  it("opens the door again when it is called off in the moment it was shut", async () => {
    await askForUpdate("0.2.0");
    const calledOff = async () => void (await callOffUpdate());
    expect(await hear({ step: "ready", version: "0.2.0" }, none, calledOff)).toEqual({ cancelled: true });
    expect(await doorNow()).toBe("open");
  });

  it("is not installed when it is called off in the very last moment", async () => {
    await askForUpdate("0.2.0");
    let counted = 0;
    const calledOffAsItCounts = async () => {
      if ((counted += 1) === 2) await callOffUpdate();
      return { long: 0, short: 0 };
    };
    expect(await hear({ step: "ready", version: "0.2.0" }, calledOffAsItCounts, soon)).toEqual({ cancelled: true });
    expect(await doorNow()).toBe("open");
    // Another version is another update.
    expect(await hear({ step: "ready", version: "0.3.0" }, none, soon)).toEqual({ go: true, making: 0 });
  });

  it("doesn't wait for videos that carry on through it, but does for answers", async () => {
    await askForUpdate("0.2.0");
    expect(await hear({ step: "ready", version: "0.2.0", videosCarryOn: true }, being(9, 1), soon)).toEqual({ go: false, making: 1 });
    expect([await doorNow(), await lastUpdate()]).toMatchObject(["closed", { state: "waiting", making: 1, videos_carry_on: true }]);
    expect(await hear({ step: "ready", version: "0.2.0", videosCarryOn: true }, being(9), soon)).toEqual({ go: true, making: 0 });
    expect(await lastUpdate()).toMatchObject({ state: "installing", videos_carry_on: true });
  });

  it("goes in at once for an owner who chose to stop what is being made, and only that time", async () => {
    await askForUpdate("0.2.0", false);
    await hear({ step: "waiting" }, none);
    await hear({ step: "building", version: "0.2.0" }, none);
    expect(await doorNow()).toBe("open");
    expect(await hear({ step: "ready", version: "0.2.0" }, being(9, 2), soon)).toEqual({ go: true, making: 0 });
    expect(await doorNow()).toBe("closed");
    await hear({ step: "went_back", version: "0.2.0", why: "engine didn't start" }, none);
    await askForUpdate("0.2.0");
    expect(await hear({ step: "ready", version: "0.2.0" }, being(9), soon)).toEqual({ go: false, making: 9 });
  });

  it("says why it went back, and opens the door", async () => {
    await askForUpdate("0.2.0");
    await hear({ step: "ready", version: "0.2.0" }, none, soon);
    await hear({ step: "went_back", version: "0.2.0", why: "engine didn't start" }, none);
    expect(await lastUpdate()).toMatchObject({ state: "went_back", why: "engine didn't start" });
    expect(await doorNow()).toBe("open");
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
