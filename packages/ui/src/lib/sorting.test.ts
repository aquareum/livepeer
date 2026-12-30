import { describe, expect, it } from "vitest";

import { pressed, sortRows } from "./sorting";

const same = <T,>(value: T) => value;

describe("sortRows", () => {
  it("orders amounts by size and not by how they are written", () => {
    expect(sortRows([9, 120, 0.5], same, true)).toEqual([120, 9, 0.5]);
    expect(sortRows([9, 120, 0.5], same, false)).toEqual([0.5, 9, 120]);
  });

  it("orders words as people do", () => {
    expect(sortRows(["clip 10", "Banner", "clip 2", "apple"], same, false)).toEqual(["apple", "Banner", "clip 2", "clip 10"]);
  });

  it("keeps rows with nothing to sort by last, both ways round", () => {
    expect(sortRows([null, 1, Number.NaN, 2], same, true)).toEqual([2, 1, null, Number.NaN]);
    expect(sortRows([null, 1, undefined, 2], same, false)).toEqual([1, 2, null, undefined]);
  });

  it("keeps the order of rows that are equal, and leaves the list it was given alone", () => {
    const rows = [{ id: "a", spent: 1 }, { id: "b", spent: 2 }, { id: "c", spent: 1 }];
    expect(sortRows(rows, (row) => row.spent, true).map((row) => row.id)).toEqual(["b", "a", "c"]);
    expect(rows.map((row) => row.id)).toEqual(["a", "b", "c"]);
  });
});

describe("pressed", () => {
  it("starts with the most for amounts and with A for words", () => {
    expect(pressed(null, "cost", [null, 3])).toEqual({ key: "cost", descending: true });
    expect(pressed(null, "name", ["Ada"])).toEqual({ key: "name", descending: false });
  });

  it("turns round when pressed again, and starts afresh on another column", () => {
    expect(pressed({ key: "cost", descending: true }, "cost", [3])).toEqual({ key: "cost", descending: false });
    expect(pressed({ key: "cost", descending: false }, "jobs", [3])).toEqual({ key: "jobs", descending: true });
  });
});
