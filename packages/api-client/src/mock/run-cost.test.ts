import { describe, expect, it } from "vitest";

import { createApiClient } from "../index";
import { createMockProvider } from "../provider";

describe("a sample run", () => {
  it("costs what its price said, by the run or by the time it took", async () => {
    const api = createApiClient({ provider: createMockProvider(), env: { MOCK_ONLY: "1" }, pricing: { creditsPerUsd: 100, default: 1 } });
    expect((await api.runCapability("image-to-video", { prompt: "A harbour" })).data.credits_charged).toBe(35);
    // Less than a credit's worth of time is a credit.
    expect((await api.runCapability("video-understanding", { prompt: "A harbour" })).data.credits_charged).toBe(1);
  });
});
