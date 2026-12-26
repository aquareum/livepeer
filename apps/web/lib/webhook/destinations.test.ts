import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { called } = vi.hoisted(() => ({ called: vi.fn() }));
vi.mock("../key-notices/send", async (original) => ({ ...(await original<typeof import("../key-notices/send")>()), callPublic: called }));

import { emptyDatabase, everythingKept, useTestDatabase } from "../data/testing";
import { DestinationRefused, MOST_DESTINATIONS, addDestination, alertDestinations, alertSenders, removeDestination } from "./index";

useTestDatabase();
beforeEach(async () => {
  vi.unstubAllEnvs();
  vi.stubEnv("MOCK_ONLY", "");
  vi.stubEnv("ENGINE_URL", "http://engine.test");
  vi.stubEnv("SESSION_SECRET", "a-secret-for-tests-that-is-long-enough");
  vi.stubEnv("ALERT_WEBHOOK_URL", "");
  vi.stubEnv("ALERT_WEBHOOK_SECRET", "");
  called.mockReset().mockResolvedValue({ sent: true });
  await emptyDatabase();
});
afterAll(() => vi.unstubAllEnvs());

const SLACK = "https://hooks.slack.com/services/T0/B0/very-secret";
const DISCORD = "https://discord.com/api/webhooks/1/x";
const message = { type: "alert" as const, timestamp: "2026-12-26T00:00:00.000Z", data: { instance: "Acme", kind: "funds_low", over: false, title: "Low", about: "Add more.", url: null } };
const slack = { service: "slack", name: "#ops", address: SLACK } as const;

describe("a destination added in the console", () => {
  it("is tested first, kept sealed, called after that and gone once removed", async () => {
    expect(await alertDestinations()).toEqual([]);
    const { id, secret } = await addDestination({ ...slack, name: " #ops " });
    expect(secret).toBeNull();
    expect(String(called.mock.calls[0]?.[0])).toBe(SLACK);
    expect(await alertDestinations()).toEqual([{ id, name: "#ops", service: "slack", host: "hooks.slack.com", fixed: false, problem: null }]);
    expect(await everythingKept()).not.toContain("very-secret");
    expect(await (await alertSenders())[0]?.sender.send("msg_1", message)).toEqual({ sent: true });
    expect(called).toHaveBeenCalledTimes(2);
    expect(await removeDestination(id)).toBe("#ops");
    expect(await removeDestination(id)).toBeNull();
    expect(await alertDestinations()).toEqual([]);
  });

  it("can be one of several, also of one service, and never the same address twice", async () => {
    await addDestination(slack);
    await addDestination({ ...slack, name: "#money", address: `${SLACK}-2` });
    await addDestination({ service: "discord", name: "Mods", address: DISCORD });
    expect((await alertDestinations()).map(({ name }) => name)).toEqual(["#ops", "#money", "Mods"]);
    expect(await alertSenders()).toHaveLength(3);
    await expect(addDestination({ ...slack, name: "Again" })).rejects.toThrow("Alerts already go there, as #ops.");
    const both = await Promise.allSettled([addDestination({ ...slack, address: `${SLACK}-3` }), addDestination({ ...slack, address: `${SLACK}-3` })]);
    expect(both.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("isn't added past the most there can be", async () => {
    for (let each = 0; each < MOST_DESTINATIONS; each += 1) await addDestination({ ...slack, address: `${SLACK}-${each}` });
    await expect(addDestination(slack)).rejects.toThrow("Remove one first");
  });

  it("isn't kept when the test doesn't arrive", async () => {
    called.mockResolvedValue({ sent: false, problem: "the server answered 404" });
    await expect(addDestination(slack)).rejects.toThrow("the server answered 404");
    expect(await alertDestinations()).toEqual([]);
  });

  it("is signed when it is a server of the team's own, with a secret that is answered once", async () => {
    const { secret } = await addDestination({ service: "other", name: "Pager", address: "https://alerts.example.com/in?key=in-the-address" });
    expect(secret).toMatch(/^whsec_/);
    expect(called).not.toHaveBeenCalled();
    const kept = await everythingKept();
    expect(kept).not.toContain((secret as string).slice(6));
    expect(kept).not.toContain("in-the-address");
    await (await alertSenders())[0]?.sender.send("msg_1", message);
    expect(called.mock.calls[0]?.[1]).toMatchObject({ "webhook-id": "msg_1", "webhook-signature": expect.stringMatching(/^v1,/) });
  });

  it("is refused where it can't be used, isn't the chosen service's, or has no name", async () => {
    for (const [service, address, name] of [["slack", DISCORD, "a"], ["discord", "https://example.com/a", "a"], ["other", SLACK, "a"], ["teams", SLACK, "a"], ["other", "http://alerts.example.com", "a"], ["other", "https://10.0.0.4/a", "a"], ["slack", "not an address", "a"], ["slack", SLACK, " "], ["slack", SLACK, "x".repeat(41)]] as const) {
      await expect(addDestination({ service, name, address }), `${service} ${address}`).rejects.toBeInstanceOf(DestinationRefused);
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("stands beside one set where the instance runs", async () => {
    vi.stubEnv("ALERT_WEBHOOK_URL", SLACK);
    await expect(addDestination(slack)).rejects.toThrow("set where the instance runs");
    await addDestination({ service: "discord", name: "Mods", address: DISCORD });
    expect(await alertDestinations()).toMatchObject([{ name: "Slack", fixed: true }, { name: "Mods", fixed: false }]);
    expect(await alertSenders()).toHaveLength(2);
  });

  it("says so when its address can't be read any more, and can still be removed", async () => {
    const { id } = await addDestination(slack);
    vi.stubEnv("SESSION_SECRET", "another-secret-for-tests-that-is-long-enough");
    expect(await alertDestinations()).toMatchObject([{ name: "#ops", service: null, problem: expect.stringContaining("SESSION_SECRET") }]);
    expect(await alertSenders()).toEqual([]);
    expect(await removeDestination(id)).toBe("#ops");
  });
});
