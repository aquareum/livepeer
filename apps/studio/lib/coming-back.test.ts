import type { ComposerValue } from "@livepeer/user-app";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { noteLeaving, takeArrival } from "./arrival";
import { keepDraft, takeDraft } from "./draft";

const written = { prompt: "A harbour at first light", aspect: "16:9", durationSeconds: 5, app: null, model: null, cast: null } as unknown as ComposerValue;

function tab(): Storage {
  const kept = new Map<string, string>();
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) } as unknown as Storage;
}

beforeEach(() => {
  vi.stubGlobal("sessionStorage", tab());
  return () => vi.unstubAllGlobals();
});

describe("what was written before signing in", () => {
  it("comes back once, and is ready to send only when the arrow was pressed", () => {
    keepDraft(written, "send");
    expect(takeDraft()).toMatchObject({ value: { prompt: "A harbour at first light" }, pressed: true });
    expect(takeDraft()).toBeNull();
    keepDraft(written, "enter");
    expect(takeDraft()).toMatchObject({ pressed: false });
    keepDraft(written, null);
    expect(takeDraft()).toMatchObject({ pressed: false });
    keepDraft({ ...written, prompt: "  " }, "send");
    expect(takeDraft()).toMatchObject({ pressed: false });
  });

  it("waits for the arrow again when they were away long", () => {
    keepDraft(written, "send");
    expect(takeDraft(Date.now() + 16 * 60_000)).toMatchObject({ value: { prompt: "A harbour at first light" }, pressed: false });
  });

  it("is let go where nothing is kept, or what is kept can't be read", () => {
    sessionStorage.setItem("studio:draft", "{");
    expect(takeDraft()).toBeNull();
    sessionStorage.setItem("studio:draft", '{"value":{}}');
    expect(takeDraft()).toBeNull();
    vi.stubGlobal("sessionStorage", undefined);
    expect(() => keepDraft(written, "send")).not.toThrow();
    expect(takeDraft()).toBeNull();
  });
});

describe("coming back from signing in", () => {
  it("is greeted once", () => {
    noteLeaving("connect");
    expect(takeArrival()).toBe("connect");
    expect(takeArrival()).toBeNull();
    sessionStorage.setItem("studio:arrival", "elsewhere");
    expect(takeArrival()).toBeNull();
  });
});
