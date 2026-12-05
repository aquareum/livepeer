import { describe, expect, it } from "vitest";

import { COMPOSER_DEFAULTS, composerDefaults, emptyComposer, sendsOn } from "./composer-defaults";

const key = (over: Partial<Parameters<typeof sendsOn>[0]> = {}) => ({ key: "Enter", shiftKey: false, metaKey: false, ctrlKey: false, isComposing: false, ...over });

describe("what a composer starts from", () => {
  it("starts at the person's shape and length", () => {
    const defaults = composerDefaults({ defaultAspect: "9:16", defaultDuration: 10, enterSends: false });
    expect(emptyComposer(defaults)).toMatchObject({ aspect: "9:16", durationSeconds: 10, prompt: "", attachments: [] });
    expect(defaults.enterSends).toBe(false);
  });

  it("starts at 16:9 and 5 seconds for a guest, and when preferences can't be read", () => {
    expect(composerDefaults(null)).toEqual(COMPOSER_DEFAULTS);
    expect(emptyComposer()).toMatchObject({ aspect: "16:9", durationSeconds: 5 });
  });
});

describe("what Enter does in a composer", () => {
  it("sends on Enter and adds a line on Shift Enter when Enter sends is on", () => {
    expect(sendsOn(key(), true)).toBe(true);
    expect(sendsOn(key({ shiftKey: true }), true)).toBe(false);
  });

  it("adds a line on Enter when Enter sends is off, and sends on ⌘ Enter or Ctrl Enter", () => {
    expect(sendsOn(key(), false)).toBe(false);
    expect(sendsOn(key({ metaKey: true }), false)).toBe(true);
    expect(sendsOn(key({ ctrlKey: true }), false)).toBe(true);
  });

  it("never sends while a character is being composed, or on another key", () => {
    expect(sendsOn(key({ isComposing: true }), true)).toBe(false);
    expect(sendsOn(key({ isComposing: true, metaKey: true }), false)).toBe(false);
    expect(sendsOn(key({ key: "a" }), true)).toBe(false);
  });
});
