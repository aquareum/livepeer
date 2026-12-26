import { describe, expect, it } from "vitest";

import { roomBox } from "./room-box";

describe("where a shot goes when the lights are down", () => {
  it("reaches both edges of a phone, with square corners", () => {
    expect(roomBox("16:9", { width: 390, height: 844 })).toMatchObject({ x: 0, width: 390, radius: 0 });
  });

  it("stays inside a phone that is wider than the shot is", () => {
    const box = roomBox("9:16", { width: 430, height: 700 });
    expect(box.height).toBe(700);
    expect(box.width).toBeLessThan(430);
    expect(box.radius).toBe(18);
  });

  it("keeps a margin on a larger window, in every shape", () => {
    for (const shape of ["16:9", "9:16", "1:1"] as const) {
      const box = roomBox(shape, { width: 1440, height: 900 });
      expect(Math.min(box.x, box.y)).toBeCloseTo(32);
      expect(box.x * 2 + box.width).toBeCloseTo(1440);
      expect(box.y * 2 + box.height).toBeCloseTo(900);
    }
  });
});
