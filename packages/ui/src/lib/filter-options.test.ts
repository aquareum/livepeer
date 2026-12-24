import { describe, expect, it } from "vitest";

import { filterOptions } from "./filter-options";

const GROUPS = [
  { label: "Video", options: [{ value: "a", label: "Grok Imagine Lite", keywords: "storyboard/fal-grok-imagine-lite-t2v" }] },
  { label: "Processing", options: [{ value: "b", label: "Ffmpeg trim video" }, { value: "c", label: "Ffmpeg merge videos" }] },
];
const found = (query: string) => filterOptions(GROUPS, query).map(({ label, options }) => [label, options.map(({ value }) => value)]);

describe("filterOptions", () => {
  it("gives everything back for an empty search", () => {
    expect(filterOptions(GROUPS, "  ")).toBe(GROUPS);
  });

  it("finds a word anywhere in a name, whatever its case, and drops groups with nothing in them", () => {
    expect(found("TRIM")).toEqual([["Processing", ["b"]]]);
  });

  it("finds by keywords", () => {
    expect(found("t2v")).toEqual([["Video", ["a"]]]);
  });

  it("needs every word, in any order", () => {
    expect(found("video merge")).toEqual([["Processing", ["c"]]]);
    expect(found("grok trim")).toEqual([]);
  });
});
