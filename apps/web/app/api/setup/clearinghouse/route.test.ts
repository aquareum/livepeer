import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const takeReport = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/operator/clearinghouse", () => ({ LONGEST_REPORT: 2000, takeReport }));

import { POST } from "./route";

const post = (headers: Record<string, string>) => POST(new NextRequest("http://localhost/api/setup/clearinghouse", { method: "POST", headers, body: "{}" }));

describe("where the setup command reports", () => {
  beforeEach(() => takeReport.mockClear());

  it("passes on a report of a length it can take", async () => {
    expect((await post({ "content-length": "2" })).status).toBe(204);
    expect(takeReport).toHaveBeenCalledOnce();
  });

  it("answers 404 without reading one that is too long, or that doesn't say how long it is", async () => {
    expect((await post({ "content-length": "2001" })).status).toBe(404);
    expect((await post({})).status).toBe(404);
    expect(takeReport).not.toHaveBeenCalled();
  });
});
