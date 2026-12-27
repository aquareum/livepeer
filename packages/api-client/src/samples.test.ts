import { existsSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { sampleOf } from "./mock/samples";

describe("what a sample instance gives back", () => {
  it("is a real clip or still, in the shape asked for, and the app has the file", () => {
    for (const kind of ["video", "image"] as const) {
      for (const aspect of ["16:9", "9:16", "1:1"] as const) {
        for (const prompt of ["A fox in snow", "A boat at dawn"]) {
          const { image, video } = sampleOf({ kind, aspect, prompt });
          expect(kind === "video" ? image : video).toBeNull();
          expect(existsSync(new URL(`../../../apps/web/public${image ?? video}`, import.meta.url))).toBe(true);
        }
      }
    }
    expect(sampleOf({ kind: "video", aspect: "9:16", prompt: "A fox" }).video).toBe("/samples/sailboat-tall.mp4");
  });

  it("is the boat for water and the fox for the rest", () => {
    const wide = (prompt: string) => sampleOf({ kind: "video", aspect: "16:9", prompt }).video;
    expect(wide("a paper boat drifting down a rainy street")).toBe("/samples/sailboat.mp4");
    expect(wide("a train crossing a viaduct")).toBe("/samples/fox.mp4");
  });

  it("is nothing for sound, which has no sample", () => {
    expect(sampleOf({ kind: "audio", aspect: "1:1", prompt: "piano" })).toEqual({ image: null, video: null });
  });
});
