import type { GenerationRequest } from "@livepeer/api-client/types";
import { describe, expect, it } from "vitest";

import { downloadName } from "./download-name";

const request = (prompt: string): GenerationRequest => ({ kind: "video", app: "text-to-video", prompt, aspect: "16:9", duration_seconds: 5, resolution: null });

describe("the name of a downloaded file", () => {
  it("is its first words, without what a file name can't hold", () => {
    expect(downloadName({ request: request("A slow push: along a harbour, at first light"), video: "/v" })).toBe("a-slow-push-along-a-harbour.mp4");
    expect(downloadName({ request: request("Très tôt"), video: null })).toBe("très-tôt.png");
  });

  it("says what it is when no word can be used", () => {
    expect(downloadName({ request: request("…"), video: null })).toBe("picture.png");
  });
});
