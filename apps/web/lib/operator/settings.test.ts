import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { preset } from "@livepeer/config";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { schema } from "@livepeer/db";

import { rowsOf, testDatabase, useTestDatabase } from "../data/testing";
import { effectiveInstance, forgetInstance, instance } from "../instance";
import { readSettings, settingsOf, withCapabilities, withSettings } from "../instance-overrides";
import { postgresConversationStore } from "../conversations/postgres";
import { currentSettings, resetSettings, saveSettings, settingsChange } from "./settings";
import { postgresSettingsStore, settingsStore } from "./settings-store";

const dir = mkdtempSync(path.join(tmpdir(), "livepeer-settings-"));
const file = path.join(dir, "instance.config.json");
const deployed = JSON.stringify({ name: "Northlight", domain: "video.example.test", surfaces: { app: true, console: true, api: true, mcp: false }, auth: { provider: "mock", signUp: "invite" }, privacy: { retainChats: false }, theme: { dark: { primary: "oklch(0.9 0 0)" } } });

/** For a save that is about something else than what a credit is worth. */
const sameRate = () => 100;

useTestDatabase();

beforeAll(() => {
  writeFileSync(file, deployed);
  vi.stubEnv("INSTANCE_CONFIG", file);
  vi.stubEnv("DATABASE_URL", "");
  // These tests are about the instance's own database, which mock-only mode (as CI runs) keeps conversations out of.
  vi.stubEnv("MOCK_ONLY", "");
});
afterEach(async () => {
  await resetSettings("settings");
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("the two layers over the deployed config", () => {
  const base = preset("full");

  it("reads a config as the Settings page's fields and lays them back to the same config", () => {
    expect(withSettings(base, settingsOf(base))).toMatchObject({ name: base.name, surfaces: base.surfaces });
    const changed = withSettings(base, { ...settingsOf(base), name: "  Harbour  ", domain: "", signUp: "closed", surfaces: { app: false, api: true, mcp: true, mobile: false, mobileConsole: false }, adultContent: true });
    expect(changed).toMatchObject({ name: "Harbour", auth: { signUp: "closed" }, surfaces: { app: false, console: base.surfaces.console }, content: { adultContent: true } });
    expect(changed.domain).toBeUndefined();
  });

  it("leaves alone what the page doesn't edit: sign-in, the phone apps, the engine and the console itself", () => {
    const strict = { ...base, auth: { provider: "oidc" as const, oidc: { issuer: "https://id.example.test", clientId: "abc" } }, mobile: { ios: { bundleId: "test.example.app" } }, engine: { url: "http://engine.test" }, surfaces: { ...base.surfaces, console: false } };
    const changed = withSettings(strict, { ...settingsOf(strict), name: "Other" });
    expect(changed).toMatchObject({ auth: { provider: "oidc", oidc: strict.auth.oidc }, mobile: strict.mobile, engine: strict.engine, surfaces: { console: false } });
  });

  it("takes the deployed config's value for any saved field that is missing or of the wrong type", () => {
    const fields = settingsOf(base);
    expect(readSettings(null, fields)).toEqual(fields);
    expect(readSettings({ name: "Harbour", signUp: "sometimes", characters: "yes", surfaces: { api: false, mcp: "no" }, added: "by a later version" }, fields)).toEqual({ ...fields, name: "Harbour", surfaces: { ...fields.surfaces, api: false } });
  });

  it("lays each capability's saved settings over the config's, keeping its patterns and labels", () => {
    const start = { ...base, capabilities: { block: ["*-experimental", "music"], overrides: { music: { label: "Score", surfaces: ["studio" as const] } } }, pricing: { markup: { default: 1.3, perApp: { chat: 2 } } } };
    const changed = withCapabilities(start, { music: { enabled: true, markup: 1.5 }, "text-to-video": { enabled: false, markup: null }, chat: { enabled: true, markup: null } });
    expect(changed.capabilities).toEqual({ block: ["*-experimental", "text-to-video"], overrides: { music: { label: "Score", surfaces: ["studio"] } } });
    expect(changed.pricing).toEqual({ markup: { default: 1.3, perApp: { music: 1.5 } } });
    expect(withCapabilities(start, {})).toBe(start);
  });
});

describe("settings saved from the console", () => {
  it("applies what is saved over the deployed config, and never writes that config", async () => {
    const before = await currentSettings();
    expect(before).toMatchObject({ saved: false, ignored: false, source: file, settings: { name: "Northlight", signUp: "invite", primaryDark: "oklch(0.9 0 0)" } });

    expect(await saveSettings({ ...before.settings, name: "Harbour", surfaces: { ...before.settings.surfaces, api: false } })).toEqual({ ok: true });
    expect(await instance()).toMatchObject({ name: "Harbour", domain: "video.example.test", surfaces: { api: false, console: true }, auth: { provider: "mock", signUp: "invite" } });
    expect(await currentSettings()).toMatchObject({ saved: true, ignored: false });
    expect(readFileSync(file, "utf8")).toBe(deployed);
    expect(await rowsOf("instance_settings")).toEqual([expect.objectContaining({ settings: expect.objectContaining({ name: "Harbour" }) })]);
  });

  it("refuses a save that wouldn't make a valid config, and keeps a logo only as something safe to draw", async () => {
    const { settings } = await currentSettings();
    expect(await saveSettings({ ...settings, name: "   " })).toMatchObject({ ok: false });
    expect((await instance()).name).toBe("Northlight");
    expect(await saveSettings({ ...settings, logoSymbol: "not an image" })).toMatchObject({ ok: false, error: expect.stringMatching(/^Symbol: /) });

    const svg = (body: string) => `data:image/svg+xml;base64,${Buffer.from(body).toString("base64")}`;
    expect(await saveSettings({ ...settings, logoSymbol: svg('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle r="4"/></svg>') })).toEqual({ ok: true });
    const kept = (await instance()).logo?.symbol ?? "";
    expect(Buffer.from(kept.split(",")[1] ?? "", "base64").toString()).toContain("<circle");
    expect(Buffer.from(kept.split(",")[1] ?? "", "base64").toString()).not.toContain("script");
  });

  it("says which settings a save changed, and only names a logo", async () => {
    const { settings } = await currentSettings();
    const after = { ...settings, signUp: "open" as const, logoSymbol: "data:image/png;base64,AAAA", surfaces: { ...settings.surfaces, mcp: !settings.surfaces.mcp } };
    expect(settingsChange(settings, after)).toBe(`Changed sign-up to open, symbol, MCP server ${after.surfaces.mcp ? "on" : "off"}.`);
    expect(settingsChange(settings, settings)).toBe("Saved with nothing changed.");
  });

  it("resets to the deployed config", async () => {
    const { settings } = await currentSettings();
    await saveSettings({ ...settings, name: "Harbour" });
    await resetSettings("settings");
    expect(await instance()).toMatchObject({ name: "Northlight" });
    expect(await currentSettings()).toMatchObject({ saved: false });
  });

  it("remembers that an instance was deployed to sell after selling is turned off, so it can be turned back on", async () => {
    const { settings } = await currentSettings();
    expect(await saveSettings({ ...settings, mode: "owner" })).toEqual({ ok: true });
    expect(await currentSettings()).toMatchObject({ settings: { mode: "owner" }, deployedSelling: true });
    expect(await saveSettings({ ...settings, mode: "merchant" })).toEqual({ ok: true });
    expect(await currentSettings()).toMatchObject({ settings: { mode: "merchant" }, deployedSelling: true });
  });

  it("doesn't take an instance deployed without selling for one that sells, whatever was saved", async () => {
    vi.stubEnv("INSTANCE_CONFIG_JSON", JSON.stringify({ ...JSON.parse(deployed), payments: { mode: "owner" } }));
    const { settings, deployedSelling } = await currentSettings();
    expect(deployedSelling).toBe(false);
    await saveSettings({ ...settings, mode: "merchant" });
    expect(await currentSettings()).toMatchObject({ settings: { mode: "merchant" }, deployedSelling: false });
    vi.stubEnv("INSTANCE_CONFIG_JSON", "");
  });

  it("leaves out a saved change that no longer makes a valid config, says so, and keeps serving", async () => {
    const { settings } = await currentSettings();
    await saveSettings({ ...settings, name: "Harbour" });
    // As if a later version's schema no longer allowed what an earlier one saved.
    await settingsStore().saveSettings({ ...settings, name: "" }, sameRate);
    forgetInstance();
    expect(await effectiveInstance()).toMatchObject({ config: { name: "Northlight" }, saved: { settings: true }, ignored: { settings: true } });
    expect(await currentSettings()).toMatchObject({ ignored: true, settings: { name: "Northlight" } });
    // Saving again replaces it.
    expect(await saveSettings({ ...settings, name: "Harbour" })).toEqual({ ok: true });
    expect(await currentSettings()).toMatchObject({ ignored: false, settings: { name: "Harbour" } });
  });

  it("follows a change to the deployed config at once, with what was saved still laid over it", async () => {
    const { settings } = await currentSettings();
    await saveSettings({ ...settings, name: "Harbour" });
    vi.stubEnv("INSTANCE_CONFIG_JSON", JSON.stringify({ name: "From the environment", surfaces: { app: true, console: true, api: true, mcp: true }, pricing: { creditsPerUsd: 250 } }));
    expect(await effectiveInstance()).toMatchObject({ base: { source: "environment", file: null }, config: { name: "Harbour", pricing: { creditsPerUsd: 250 } } });
    expect((await currentSettings()).source).toBe("the INSTANCE_CONFIG_JSON variable");
    vi.stubEnv("INSTANCE_CONFIG_JSON", "");
    expect((await instance()).pricing?.creditsPerUsd).not.toBe(250);
  });
});

describe("the settings store", () => {
  it("keeps the page's fields as one document and each capability on its own, and forgets either on its own", async () => {
    const store = postgresSettingsStore(testDatabase());
    await store.reset("settings", sameRate);
    await store.reset("capabilities", sameRate);
    expect(await store.read()).toEqual({ settings: null, capabilities: {} });

    await store.saveSettings({ name: "Harbour", surfaces: { api: false } }, sameRate);
    await store.saveSettings({ name: "Harbour Films", surfaces: { api: false } }, sameRate);
    await store.saveCapability("music", { enabled: false, markup: 1.5 });
    await store.saveCapability("chat", { enabled: true, markup: null });
    await store.saveCapability("music", { enabled: true, markup: 1.25 });
    expect(await store.read()).toEqual({ settings: { name: "Harbour Films", surfaces: { api: false } }, capabilities: { music: { enabled: true, markup: 1.25 }, chat: { enabled: true, markup: null } } });

    await store.reset("capabilities", sameRate);
    expect(await store.read()).toEqual({ settings: { name: "Harbour Films", surfaces: { api: false } }, capabilities: {} });
    await store.saveCapability("music", { enabled: false, markup: null });
    await store.reset("settings", sameRate);
    expect(await store.read()).toEqual({ settings: null, capabilities: { music: { enabled: false, markup: null } } });
    await store.reset("capabilities", sameRate);
  });

  it("keeps what new accounts start with, apart from the Settings page's fields", async () => {
    const store = postgresSettingsStore(testDatabase());
    expect(await store.readNewAccounts()).toBeNull();
    await store.saveNewAccounts({ grantId: "grant_launch", allowance: { amount: "2.00", currency: "USD" } });
    await store.saveSettings({ name: "Harbour Films" }, sameRate);
    expect(await store.readNewAccounts()).toEqual({ grantId: "grant_launch", allowance: { amount: "2.00", currency: "USD" } });
    expect((await store.read()).settings).toEqual({ name: "Harbour Films" });

    // Putting the Settings page back to the deployed config doesn't stop new people being given an allowance.
    await store.reset("settings", sameRate);
    expect(await store.readNewAccounts()).toEqual({ grantId: "grant_launch", allowance: { amount: "2.00", currency: "USD" } });

    await store.saveNewAccounts({ grantId: "grant_partners", allowance: { amount: "5.00", currency: "USD" } });
    expect(await store.readNewAccounts()).toMatchObject({ grantId: "grant_partners" });
  });
});

describe("keeping conversations", () => {
  const conversation = (id: string, updatedAt: number) => ({ id, title: id, updatedAt, owner: { userId: "usr_adam", workspace: null }, messages: [], turns: {}, asked: null });

  it("is not something the Settings page offers to switch off", async () => {
    expect((await currentSettings()).settings).not.toHaveProperty("retainChats");
  });

  it("deletes nothing on a save or a reset, even where the deployed config asks to keep nothing", async () => {
    // The deployed config here says `privacy.retainChats: false`, which is no longer read.
    const { settings } = await currentSettings();
    const store = postgresConversationStore(testDatabase());
    await store.put(conversation("cnv_old", Date.now() - 2 * 60 * 60_000));
    await store.put(conversation("cnv_recent", Date.now() - 60_000));

    expect(await saveSettings({ ...settings, name: "Harbour" })).toEqual({ ok: true });
    expect(await store.count()).toBe(2);
    await resetSettings("settings");
    expect(await store.count()).toBe(2);

    await store.delete("cnv_old");
    await store.delete("cnv_recent");
  });
});

describe("how many credits a dollar is", () => {
  const { agentConnections, agentSpending, apiKeys, apiKeySpending, instanceSettings } = schema;
  const at = new Date("2026-12-01T10:00:00Z");
  const kept = async () => {
    const db = testDatabase();
    const [[agent], [key], [agentSpent], [keySpent], rows] = await Promise.all([db.select().from(agentConnections), db.select().from(apiKeys), db.select().from(agentSpending), db.select().from(apiKeySpending), db.select().from(instanceSettings)]);
    return [agent?.limitCredits, agent?.dailyLimitCredits, key?.limitCredits, key?.dailyLimitCredits, agentSpent?.credits, keySpent?.credits, key?.firstCall?.credits_charged, (rows.find(({ id }) => id === "key-rules")?.settings as { limitCredits: number }).limitCredits];
  };

  it("keeps every limit, and what was spent, worth the same when it is changed and when it is reset", async () => {
    writeFileSync(file, deployed);
    forgetInstance();
    const db = testDatabase();
    await db.insert(agentConnections).values({ id: "agc_1", userId: "usr_1", clientHash: "h", name: "Agent", redirectUri: "https://agent.example.test", createdAt: at, lastUsedAt: at, limitCredits: 500, dailyLimitCredits: null });
    await db.insert(agentSpending).values({ holderId: "agc_1", ref: "r", credits: 12.5, createdAt: at });
    await db.insert(apiKeys).values({ id: "key_1", userId: "usr_1", label: "Key", prefix: "lpi_a", tokenHash: "t", createdAt: at, limitCredits: 2500, dailyLimitCredits: 300, firstCall: { at: at.toISOString(), app: "text-to-video", credits_charged: 154, refused: null } });
    await db.insert(apiKeySpending).values({ holderId: "key_1", ref: "r", credits: 154, createdAt: at });
    await db.insert(instanceSettings).values({ id: "key-rules", settings: { maxDays: null, limitCredits: 2000, models: null, daysSince: null } });
    const before = await kept();
    const { settings } = await currentSettings();

    expect(await saveSettings({ ...settings, creditsPerUsd: 1000 })).toEqual({ ok: true });
    expect(await kept()).toEqual([5000, null, 25000, 3000, 125, 1540, 1540, 20000]);
    // Saved again, or with something else changed, nothing moves.
    await saveSettings({ ...settings, creditsPerUsd: 1000, name: "Harbour" });
    expect((await kept())[0]).toBe(5000);
    expect((await instance()).pricing?.creditsPerUsd).toBe(1000);

    await resetSettings("settings");
    expect(await kept()).toEqual(before);
  });

  it("takes only a whole number people can read, and leaves alone one the instance was deployed with", async () => {
    const { settings } = await currentSettings();
    for (const creditsPerUsd of [0, 10, 150.5, 1_000_000, Number.NaN]) expect(await saveSettings({ ...settings, creditsPerUsd })).toMatchObject({ ok: false, error: expect.stringContaining("100 to 10,000") });
    writeFileSync(file, JSON.stringify({ ...JSON.parse(deployed), pricing: { creditsPerUsd: 20 } }));
    forgetInstance();
    const own = (await currentSettings()).settings;
    expect(own.creditsPerUsd).toBe(20);
    expect(await saveSettings({ ...own, name: "Harbour" })).toEqual({ ok: true });
    writeFileSync(file, deployed);
    forgetInstance();
  });
});
