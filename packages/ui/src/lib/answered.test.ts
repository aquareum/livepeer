import { describe, expect, it, vi } from "vitest";

import { answered } from "./answered";

/** What Next.js throws in the browser when a server action answers with a redirect. */
const leaving = () => Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/console/api;307;" });

describe("waiting on a change", () => {
  it("gives its answer, and its failure", async () => {
    await expect(answered(Promise.resolve("made"))).resolves.toBe("made");
    await expect(answered(Promise.reject(new Error("lost")))).rejects.toThrow("lost");
    await expect(answered(Promise.reject(Object.assign(new Error("hidden"), { digest: "1234" })))).rejects.toThrow("hidden");
  });

  it("says nothing when the page is being left", async () => {
    const said = vi.fn();
    void answered(Promise.reject(leaving())).then(said, said);
    await new Promise((done) => setTimeout(done, 5));
    expect(said).not.toHaveBeenCalled();
  });
});
