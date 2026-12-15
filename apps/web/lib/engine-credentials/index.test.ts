import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

interface Sells {
  client: { registerPerson: (id: string) => Promise<void> };
  tokens: { tokenFor: (id: string) => Promise<string>; forget: (id: string) => void };
}
const sells = vi.hoisted(() => ({ value: null as null | Sells }));
const keys = vi.hoisted(() => ({ builderKeyFor: vi.fn(async () => "lpk_made"), keptBuilderKey: vi.fn(async () => "lpk_kept"), forgetBuilderKey: vi.fn(async () => {}) }));

vi.mock("../payments/pymthouse", () => ({ pymthouse: async () => sells.value }));
vi.mock("../builder-keys", () => keys);

const { engineCredentials } = await import("./index");

afterEach(() => {
  sells.value = null;
  vi.clearAllMocks();
});

describe("a person's engine credential", () => {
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
    sells.value = { client: { registerPerson: async () => {} }, tokens: { tokenFor: async (id) => `rt_${id}`, forget } };
    const credentials = await engineCredentials();
    await credentials.prepare({ userId: "sub-1" });
    expect(await credentials.tokenFor("sub-1")).toBe("rt_sub-1");
    await credentials.forget("sub-1");
    expect(forget).toHaveBeenCalledWith("sub-1");
    expect(keys.builderKeyFor).not.toHaveBeenCalled();
    expect(keys.keptBuilderKey).not.toHaveBeenCalled();
  });

  it("is asked for once the person is registered with PymtHouse, which mints none for anyone else", async () => {
    const calls: string[] = [];
    sells.value = {
      client: { registerPerson: async (id) => void calls.push(`register ${id}`) },
      tokens: {
        tokenFor: async (id) => {
          calls.push(`token ${id}`);
          return `rt_${id}`;
        },
        forget: () => {},
      },
    };
    const credentials = await engineCredentials();
    await credentials.prepare({ userId: "sub-1" });
    expect(calls).toEqual(["register sub-1", "token sub-1"]);
    // Only a sign-in registers anyone: a later call asks for the token alone.
    await credentials.tokenFor("sub-1");
    expect(calls).toEqual(["register sub-1", "token sub-1", "token sub-1"]);
  });

  it("is still asked for when PymtHouse refuses to register them, as they may be registered already", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const tokenFor = vi.fn(async (id: string) => `rt_${id}`);
    sells.value = { client: { registerPerson: async () => Promise.reject(new Error("PymtHouse refused to register a person: HTTP 503")) }, tokens: { tokenFor, forget: () => {} } };
    const credentials = await engineCredentials();
    await expect(credentials.prepare({ userId: "sub-1" })).resolves.toBeUndefined();
    expect(tokenFor).toHaveBeenCalledWith("sub-1");
    expect(error.mock.calls).toEqual([["[auth] this sign-in is not registered with PymtHouse: PymtHouse refused to register a person: HTTP 503"]]);
    error.mockRestore();
  });

  it("is none while PymtHouse can't mint one, and the sign-in still goes ahead", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sells.value = { client: { registerPerson: async () => {} }, tokens: { tokenFor: async () => Promise.reject(new Error("The router cannot allot right now")), forget: () => {} } };
    const credentials = await engineCredentials();
    await expect(credentials.prepare({ userId: "sub-1" })).resolves.toBeUndefined();
    expect(await credentials.tokenFor("sub-1")).toBeNull();
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});
