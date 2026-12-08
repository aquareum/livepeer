import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const sells = vi.hoisted(() => ({ value: null as null | { client?: { mintRouterToken: (id: string, key: string) => Promise<{ token: string }> }; tokens: { tokenFor: (id: string) => Promise<string>; forget: (id: string) => void } } }));
const keys = vi.hoisted(() => ({ builderKeyFor: vi.fn(async () => "lpk_made"), keptBuilderKey: vi.fn(async () => "lpk_kept"), forgetBuilderKey: vi.fn(async () => {}) }));

vi.mock("../payments/pymthouse", () => ({ pymthouse: async () => sells.value }));
vi.mock("../builder-keys", () => keys);

const { engineCredentials } = await import("./index");

afterEach(() => {
  sells.value = null;
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("a person's engine credential", () => {
  it("limits the direct key to the configured demo subject", async () => {
    vi.stubEnv("DEMO_BUILDER_SUBJECT", "demo");
    vi.stubEnv("DEMO_BUILDER_API_KEY", "test-key");
    const mintRouterToken = vi.fn(async () => ({ token: "direct-router-token" }));
    sells.value = { client: { mintRouterToken }, tokens: { tokenFor: async (id) => `rt_${id}`, forget: () => {} } };
    const credentials = await engineCredentials();
    expect(await credentials.tokenFor("demo")).toBe("direct-router-token");
    expect(mintRouterToken).toHaveBeenCalledWith("demo", "test-key");
    expect(await credentials.tokenFor("other")).toBe("rt_other");
    vi.stubEnv("DEMO_BUILDER_API_KEY", "");
    await expect(credentials.tokenFor("demo")).rejects.toThrow("Demo builder credential is missing");
  });
  it("is their kept builder key on an instance that doesn't sell through PymtHouse", async () => {
    const credentials = await engineCredentials();
    await credentials.prepare({ userId: "usr_1" });
    expect(keys.builderKeyFor).toHaveBeenCalledWith({ userId: "usr_1" });
    expect(await credentials.tokenFor("usr_1")).toBe("lpk_kept");
    await credentials.forget("usr_1");
    expect(keys.forgetBuilderKey).toHaveBeenCalledWith("usr_1");
  });

  it("is a router token minted for them on a PymtHouse instance, and never a builder key", async () => {
    const forget = vi.fn();
    sells.value = { tokens: { tokenFor: async (id) => `rt_${id}`, forget } };
    const credentials = await engineCredentials();
    await credentials.prepare({ userId: "sub-1" });
    expect(await credentials.tokenFor("sub-1")).toBe("rt_sub-1");
    await credentials.forget("sub-1");
    expect(forget).toHaveBeenCalledWith("sub-1");
    expect(keys.builderKeyFor).not.toHaveBeenCalled();
    expect(keys.keptBuilderKey).not.toHaveBeenCalled();
  });

  it("is none while PymtHouse can't mint one, and the sign-in still goes ahead", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sells.value = { tokens: { tokenFor: async () => Promise.reject(new Error("The router cannot allot right now")), forget: () => {} } };
    const credentials = await engineCredentials();
    await expect(credentials.prepare({ userId: "sub-1" })).resolves.toBeUndefined();
    expect(await credentials.tokenFor("sub-1")).toBeNull();
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});
