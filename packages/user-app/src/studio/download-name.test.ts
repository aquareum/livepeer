import { describe, expect, it } from "vitest";

import { downloadName } from "./download-name";

describe("the name of a downloaded file", () => {
  it("is its first words, without what a file name can't hold", () => {
    expect(downloadName({ words: "A slow push: along a harbour, at first light", video: true })).toBe("a-slow-push-along-a-harbour.mp4");
    expect(downloadName({ words: "Très tôt", video: false })).toBe("très-tôt.png");
  });

  it("says what it is when no word can be used", () => {
    expect(downloadName({ words: "…", video: false })).toBe("picture.png");
  });
});
