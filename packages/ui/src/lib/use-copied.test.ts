import { afterEach, describe, expect, it, vi } from "vitest";

import { copyText } from "./use-copied";

afterEach(() => vi.unstubAllGlobals());

describe("copying", () => {
  it("copies what it is given and says so", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyText("job_1")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("job_1");
  });

  it("says it didn't, and throws nothing, on a page with no clipboard or where it is refused", async () => {
    vi.stubGlobal("navigator", {});
    expect(await copyText("job_1")).toBe(false);
    vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.reject(new DOMException("no", "NotAllowedError")) } });
    expect(await copyText("job_1")).toBe(false);
  });
});
