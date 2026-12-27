import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recent } from "./recent";

describe("recent", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const counted = () => {
    let reads = 0;
    return vi.fn(async () => ++reads);
  };

  it("shares one read between callers at the same moment, and answers again without asking while it is fresh", async () => {
    const read = counted();
    const ask = recent<number>({ freshMs: 10, keptMs: 100 });
    expect(await Promise.all([ask("a", read), ask("a", read)])).toEqual([1, 1]);
    expect(await ask("a", read)).toBe(1);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("gives an older answer at once and reads a newer one behind it", async () => {
    const read = counted();
    const ask = recent<number>({ freshMs: 10, keptMs: 100 });
    await ask("a", read);
    vi.advanceTimersByTime(50);
    expect(await ask("a", read)).toBe(1);
    expect(await ask("a", read)).toBe(2);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("waits for a new answer once the old one is too old", async () => {
    const read = counted();
    const ask = recent<number>({ freshMs: 10, keptMs: 100 });
    await ask("a", read);
    vi.advanceTimersByTime(100);
    expect(await ask("a", read)).toBe(2);
  });

  it("keeps the older answer when a newer one can't be read, and never remembers a failure", async () => {
    const ask = recent<number>({ freshMs: 10, keptMs: 100 });
    const failing = vi.fn(async (): Promise<number> => {
      throw new Error("down");
    });
    await expect(ask("a", failing)).rejects.toThrow("down");
    expect(await ask("a", async () => 1)).toBe(1);
    vi.advanceTimersByTime(50);
    expect(await ask("a", failing)).toBe(1);
    vi.advanceTimersByTime(50);
    await expect(ask("a", failing)).rejects.toThrow("down");
  });

  it("waits for a new answer when the caller needs the current one", async () => {
    const read = counted();
    const ask = recent<number>({ freshMs: 10, keptMs: 100 });
    await ask("a", read);
    expect(await ask("a", read, true)).toBe(1);
    vi.advanceTimersByTime(50);
    expect(await ask("a", read, true)).toBe(2);
  });

  it("keeps each key apart", async () => {
    const ask = recent<string>({ freshMs: 10, keptMs: 100 });
    expect(await ask("a", async () => "a")).toBe("a");
    expect(await ask("b", async () => "b")).toBe("b");
  });
});
