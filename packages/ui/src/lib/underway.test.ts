import { describe, expect, it } from "vitest";

import { readUnderway, seeUnderway, startUnderway } from "./underway";

describe("work this tab has asked for", () => {
  it("counts what is going, and remembers that something finished until it is looked at", () => {
    const first = startUnderway();
    const second = startUnderway();
    expect(readUnderway()).toEqual({ going: 2, finished: false });
    first(true);
    first(true);
    expect(readUnderway()).toEqual({ going: 1, finished: true });
    second(false);
    expect(readUnderway()).toEqual({ going: 0, finished: true });
    seeUnderway();
    expect(readUnderway()).toEqual({ going: 0, finished: false });
  });

  it("says nothing finished when it failed", () => {
    startUnderway()(false);
    expect(readUnderway()).toEqual({ going: 0, finished: false });
  });
});
