import { describe, expect, it } from "vitest";

import { lookBox, roomBox } from "./room-box";

describe("where a shot goes when the lights are down", () => {
  it("reaches both edges of a phone, with square corners", () => {
    expect(roomBox("16:9", { width: 390, height: 844 })).toMatchObject({ x: 0, width: 390, radius: 0 });
  });

  it("stays inside a phone that is wider than the shot is", () => {
    const box = roomBox("9:16", { width: 430, height: 700 });
    expect(box.height).toBe(700);
    expect(box.width).toBeLessThan(430);
    expect(box.radius).toBe(16);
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

describe("where something from the library is looked at", () => {
  it("keeps a tall picture's height on a wide window, with its words beside it", () => {
    const box = lookBox(9 / 16, { width: 1440, height: 900 });
    expect(box.beside).toBe(true);
    expect(box.height).toBe(820);
    expect(box.x + box.width).toBeLessThan(1440 - 400);
  });

  it("puts the words under a wide one, inside the window", () => {
    const box = lookBox(16 / 9, { width: 1440, height: 900 });
    expect(box.beside).toBe(false);
    expect(box.y + box.height).toBeLessThanOrEqual(900 - 186);
  });

  it("reaches both edges of a phone, and leaves room for the words", () => {
    expect(lookBox(16 / 9, { width: 390, height: 844 })).toMatchObject({ x: 0, width: 390, radius: 0 });
    const tall = lookBox(9 / 16, { width: 390, height: 844 });
    expect(tall.radius).toBe(16);
    expect(tall.y + tall.height).toBeLessThanOrEqual(844 - 218);
  });
});
