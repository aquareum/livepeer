import { describe, expect, it } from "vitest";

import { sortFiles } from "./attach-files";

const file = (name: string, type: string) => ({ name, type });

describe("sortFiles", () => {
  it("takes photos and videos, in the order given", () => {
    const files = [file("b.mov", "video/quicktime"), file("a.png", "image/png")];
    expect(sortFiles(files)).toEqual({ accepted: files, problem: null });
  });

  it("names the one file it can't take, and keeps the rest", () => {
    const { accepted, problem } = sortFiles([file("a.png", "image/png"), file("notes.pdf", "application/pdf")]);
    expect(accepted.map(({ name }) => name)).toEqual(["a.png"]);
    expect(problem).toBe("“notes.pdf” can’t be added. Use JPG, PNG, WebP, MP4, MOV or WebM.");
  });

  it("counts several, a folder among them", () => {
    expect(sortFiles([file("Shoot", ""), file("song.mp3", "audio/mpeg")]).problem).toMatch(/^2 of those files can’t/);
  });
});
