import { describe, expect, it, vi } from "vitest";

import { UNKNOWN_ACTION_HEADER, watchOutdated } from "./outdated";

const answering = (answer: Response) => ({ fetch: vi.fn(async () => answer) as unknown as typeof fetch });

describe("a page from before an update", () => {
  it("is found when the server doesn't know what it asks for, and still gets its answer", async () => {
    const answer = new Response("Server action not found.", { status: 404, headers: { [UNKNOWN_ACTION_HEADER]: "1" } });
    const page = answering(answer);
    const found = vi.fn();
    watchOutdated(page, found);
    expect(await page.fetch("/console/api", { method: "POST" })).toBe(answer);
    expect(found).toHaveBeenCalledOnce();
  });

  it("isn't any other failure", async () => {
    const found = vi.fn();
    const missing = answering(new Response("", { status: 404 }));
    watchOutdated(missing, found);
    await missing.fetch("/x");
    const offline = { fetch: vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch };
    watchOutdated(offline, found);
    await expect(offline.fetch("/x")).rejects.toThrow("Failed to fetch");
    expect(found).not.toHaveBeenCalled();
  });

  it("is no longer watched for once stopped", () => {
    const page = answering(new Response(""));
    const before = page.fetch;
    watchOutdated(page, vi.fn())();
    expect(page.fetch).toBe(before);
  });
});
