import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), getGeneration: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/api", () => ({ api: async () => ({ getGeneration: mocks.getGeneration }) }));

import { GET } from "../app/api/generations/[id]/route";

const ask = () => GET(new Request("http://localhost/api/generations/gen_1"), { params: Promise.resolve({ id: "gen_1" }) });

describe("following something made in the Playground", () => {
  beforeEach(() => void vi.resetAllMocks());

  it("answers with it, and never from a cache", async () => {
    mocks.getSession.mockResolvedValue({});
    mocks.getGeneration.mockResolvedValue({ data: { id: "gen_1", state: "running" } });
    const response = await ask();
    expect(await response.json()).toMatchObject({ state: "running" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.getGeneration).toHaveBeenCalledWith("gen_1");
  });

  it("asks for nothing when nobody is signed in", async () => {
    mocks.getSession.mockResolvedValue(null);
    expect((await ask()).status).toBe(401);
    expect(mocks.getGeneration).not.toHaveBeenCalled();
  });
});
