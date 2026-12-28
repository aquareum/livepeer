import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TURNED_AWAY_COOKIE, sealedTurnedAway, turnedAwayFrom } from "./session";

const jar = (value?: string) => ({ get: (name: string) => (value !== undefined && name === TURNED_AWAY_COOKIE ? { value } : undefined) });

describe("the gateway that turned someone away", () => {
  beforeEach(() => vi.stubEnv("APP_SECRET", "a-secret-for-tests-that-is-long-enough"));
  afterEach(() => vi.unstubAllEnvs());

  it("is known only from what this server sealed", () => {
    expect(turnedAwayFrom(jar(sealedTurnedAway("https://video.example.com")))).toBe("https://video.example.com");
    expect(turnedAwayFrom(jar("https://video.example.com"))).toBeNull();
    expect(turnedAwayFrom(jar())).toBeNull();
  });
});
