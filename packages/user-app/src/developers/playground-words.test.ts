import { describe, expect, it } from "vitest";

import { nextLength, nextShape, parseRequest, wordsOf } from "./playground-words";

describe("a request in the playground's form", () => {
  it("reads the words, shape and length, and falls back where one isn't there", () => {
    expect(wordsOf({ prompt: "A harbour", aspect: "9:16", duration_seconds: 10, resolution: "720p" })).toEqual({ prompt: "A harbour", shape: "9:16", seconds: 10 });
    expect(wordsOf({ prompt: 4, aspect: "21:9" })).toEqual({ prompt: "", shape: "16:9", seconds: null });
  });

  it("goes round the shapes and lengths, and starts again from one it doesn't know", () => {
    expect(["16:9", "9:16", "1:1"].map((shape) => nextShape(shape as "16:9"))).toEqual(["9:16", "1:1", "16:9"]);
    expect([5, 10, 15, 7].map(nextLength)).toEqual([10, 15, 5, 5]);
  });

  it("takes only a JSON object as a request", () => {
    expect(parseRequest('{"prompt":"A harbour"}')).toEqual({ prompt: "A harbour" });
    expect([parseRequest("[]"), parseRequest("null"), parseRequest("{")]).toEqual([null, null, null]);
  });
});
