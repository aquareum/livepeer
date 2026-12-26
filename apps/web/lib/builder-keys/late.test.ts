import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { schema } from "@livepeer/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const keyFor = vi.hoisted(() => vi.fn());
vi.mock("@livepeer/api-client", async (original) => ({ ...(await original<typeof import("@livepeer/api-client")>()), createBuilderAccess: () => ({ keyFor }) }));

import { testDatabase, useTestDatabase } from "../data/testing";
import { lateBuilderKey, newAccountsChosen } from "./index";
import { postgresBuilderKeyStore } from "./postgres";

/** Someone who signed in before the instance could give them a key: the owner who is still setting it up, above all. */
const SECRET = "a-session-secret-for-the-late-key-tests";
const dir = mkdtempSync(path.join(tmpdir(), "livepeer-late-key-"));

useTestDatabase();

beforeAll(() => {
  const configFile = path.join(dir, "instance.config.json");
  writeFileSync(configFile, JSON.stringify({ name: "Test", surfaces: { app: true, console: true, api: true, mcp: true }, payments: { provider: "batteries" } }));
  vi.stubEnv("INSTANCE_CONFIG", configFile);
  vi.stubEnv("MOCK_ONLY", "");
  vi.stubEnv("ENGINE_URL", "http://engine.test");
  vi.stubEnv("BUILDER_API_KEY", "");
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
beforeEach(async () => {
  await testDatabase().delete(schema.builderKeys);
  newAccountsChosen();
  keyFor.mockReset();
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("a key for someone already signed in", () => {
  it("is made once for everything a page asks at the same time", async () => {
    keyFor.mockResolvedValue({ ok: true, token: "lpk_new", issued: true });
    expect(await Promise.all([lateBuilderKey("usr_sam"), lateBuilderKey("usr_sam")])).toEqual(["lpk_new", "lpk_new"]);
    expect(keyFor).toHaveBeenCalledTimes(1);
  });

  it("is the one kept for them, with nothing asked of the engine", async () => {
    await postgresBuilderKeyStore(testDatabase(), SECRET).put("usr_sam", { keyId: "key_1", token: "lpk_kept" });
    expect(await lateBuilderKey("usr_sam")).toBe("lpk_kept");
    expect(keyFor).not.toHaveBeenCalled();
  });

  it("is never made for a shared key, which has a budget of its own", async () => {
    expect(await lateBuilderKey("shared-key-1")).toBeNull();
    expect(keyFor).not.toHaveBeenCalled();
  });

  it("isn't asked for again on every page while there is none, and is as soon as an owner chooses what people start with", async () => {
    keyFor.mockResolvedValue({ ok: false, problem: "no_grant", detail: "No fund is chosen." });
    expect([await lateBuilderKey("usr_sam"), await lateBuilderKey("usr_sam")]).toEqual([null, null]);
    expect(keyFor).toHaveBeenCalledTimes(1);
    newAccountsChosen();
    keyFor.mockResolvedValue({ ok: true, token: "lpk_new", issued: true });
    expect(await lateBuilderKey("usr_sam")).toBe("lpk_new");
  });
});
