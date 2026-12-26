import { describe, expect, it } from "vitest";

import { BLANK, CUT_MS, TEETH, bladeOf, cutsOf, progressOf } from "./key-shape";

describe("the picture of a key", () => {
  it("is the same for the same key, and differs between keys", () => {
    expect(cutsOf("lpi_7fQ2")).toEqual(cutsOf("lpi_7fQ2"));
    expect(cutsOf("lpi_7fQ2")).not.toEqual(cutsOf("lpi_Bk5r"));
  });

  it("has every cut deep enough to see, and none deeper than the blade", () => {
    for (const prefix of ["lpi_7fQ2", "lpi_0000", "lpi_zzzz", ""]) {
      const cuts = cutsOf(prefix);
      expect(cuts).toHaveLength(TEETH);
      for (const cut of cuts) expect(cut >= 0.22 && cut <= 1).toBe(true);
    }
  });

  it("is cut one tooth at a time, from blank to whole", () => {
    expect(progressOf(0)).toEqual(BLANK);
    const midway = progressOf(700);
    expect(midway[0]).toBe(1);
    expect(midway[TEETH - 1]).toBe(0);
    expect(progressOf(CUT_MS).every((at) => at === 1)).toBe(true);
    expect(bladeOf(BLANK)).not.toEqual(bladeOf(cutsOf("lpi_7fQ2")));
  });
});
