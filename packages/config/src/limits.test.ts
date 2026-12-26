import { describe, expect, it } from "vitest";

import { sharedKeyLimits, validateConfig } from "./index";

const config = (sharedKeys?: Record<string, number>) => validateConfig({ name: "Acme", surfaces: { app: false, console: true, api: true, mcp: false }, auth: { provider: "mock", signUp: "closed" }, ...(sharedKeys ? { api: { sharedKeys } } : {}) });

describe("a shared key's limits", () => {
  it("are an app's and not one person's, and the config can change each", () => {
    expect(sharedKeyLimits(config())).toEqual({ requestsPerMinute: 3000, atOnce: 100, giveBacksPerDay: 1000 });
    expect(sharedKeyLimits(config({ atOnce: 400 }))).toEqual({ requestsPerMinute: 3000, atOnce: 400, giveBacksPerDay: 1000 });
    expect(sharedKeyLimits(config({ giveBacksPerDay: 0 }))).toEqual({ requestsPerMinute: 3000, atOnce: 100, giveBacksPerDay: 0 });
  });

  it("can't be nothing, or more than the engine's queue holds", () => {
    expect(() => config({ atOnce: 0 })).toThrow();
    expect(() => config({ atOnce: 1001 })).toThrow();
    expect(() => config({ requestsPerMinute: 0.5 })).toThrow();
    expect(() => config({ giveBacksPerDay: -1 })).toThrow();
  });
});
