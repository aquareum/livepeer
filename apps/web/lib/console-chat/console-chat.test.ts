import { NotAvailable, createMockProvider, createOperatorClient, type Allocation } from "@livepeer/api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const browser = vi.hoisted(() => ({ session: null as Record<string, unknown> | null }));
vi.mock("../auth/session", async (original) => ({ ...(await original<typeof import("../auth/session")>()), getSession: async () => browser.session }));

import { emptyDatabase, useTestDatabase } from "../data/testing";
import { keepFunded } from "./budget";
import { consoleChat } from ".";
import { consoleLookups } from "./lookups";
import { consoleWeek } from "./week";

useTestDatabase();
beforeEach(emptyDatabase);

const holding = (available: string, status = "active") => ({ status, available: { amount: available, currency: "USD" } }) as Allocation;

describe("what pays for the console chat's answers", () => {
  const noon = new Date("2026-12-29T12:00:00Z");

  it("adds one portion when it runs low, named after the day so it is added once", async () => {
    const topUpAllocation = vi.fn(async () => holding("5.10"));
    await keepFunded({ topUpAllocation }, holding("3.00"), noon);
    expect(topUpAllocation).not.toHaveBeenCalled();
    await keepFunded({ topUpAllocation }, holding("0.10"), noon);
    expect(topUpAllocation).toHaveBeenCalledWith(expect.any(String), { amount: "5.00", currency: "USD" }, "console-chat-2026-12-29");
  });

  it("stops for the day once that is spent, and says when Funding is short or it is suspended", async () => {
    await expect(keepFunded({ topUpAllocation: async () => holding("0.00") }, holding("0.00"), noon)).rejects.toThrow(/tomorrow/);
    await expect(keepFunded({ topUpAllocation: async () => Promise.reject(new Error("no room")) }, holding("0.00"), noon)).rejects.toThrow(/Funding/);
    await expect(keepFunded({ topUpAllocation: async () => holding("5.00") }, holding("5.00", "suspended"), noon)).rejects.toBeInstanceOf(NotAvailable);
  });
});

describe("what the console's chat looks up", () => {
  const lookups = consoleLookups(createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing: { creditsPerUsd: 100, default: 1 } }), "UTC");
  const look = (name: string, words = "") => {
    const lookup = lookups.find((entry) => entry.name === name);
    if (!lookup) throw new Error(`no lookup called ${name}`);
    return lookup.run(words);
  };

  it("answers each question on sample data, and never with an email address", async () => {
    for (const { name } of lookups) {
      const found = await look(name, "this week");
      expect(found.said, name).toMatch(/\.$/);
      expect(found.text + found.said + JSON.stringify(found.rows ?? []), name).not.toMatch(/\S@\S/);
    }
  });

  it("points at the jobs that failed, and says amounts to the cent", async () => {
    const failed = await look("jobs", "failed week");
    expect(failed.jobs?.length).toBeGreaterThan(0);
    expect(failed.rows?.length).toBeLessThanOrEqual(5);
    expect(failed.rows?.map(({ job }) => job)).toEqual(failed.jobs?.slice(0, 5));
    expect(failed.more).toEqual({ label: `See all ${failed.jobs?.length} in Jobs`, href: "/console/jobs?status=failed&when=week" });
    const spent = await look("spending", "week");
    expect(spent.rows?.every(({ value }) => /^\$[\d,]+\.\d{2}$/.test(value))).toBe(true);
  });

  it("names what fails the most first", async () => {
    const { said, rows } = await look("operators");
    expect(said).toContain(rows?.[0]?.label);
    const models = await look("models", "fail the most");
    expect(models.said).toContain(models.rows?.[0]?.label);
  });
});

describe("the week the console's chat draws", () => {
  it("holds seven days of jobs, oldest first, and names who spent the most among them", async () => {
    const client = createOperatorClient({ env: { MOCK_ONLY: "1" }, provider: createMockProvider(), pricing: { creditsPerUsd: 100, default: 1 } });
    const week = await consoleWeek(client, "America/New_York");
    expect(week.days).toHaveLength(8);
    expect(week.jobs.length).toBeGreaterThan(0);
    const times = week.jobs.map(({ at }) => at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeGreaterThanOrEqual(week.days[0] ?? 0);
    expect(week.jobs.some(({ who }) => who === week.top)).toBe(true);
    expect(week.jobs.some(({ state }) => state === "failed")).toBe(true);
  });
});

describe("who has the console's chat", () => {
  it("refuses someone who doesn't run the instance, and a guest", async () => {
    browser.session = null;
    await expect(consoleChat()).rejects.toThrow();
    const now = Math.floor(Date.now() / 1000);
    browser.session = { id: "web_2", userId: "usr_demo_jo", name: "Jo", email: "jo@example.test", role: "user", operatorSource: null, authenticatedAt: now, startedAt: now, builderKey: null, expiresAt: now + 86_400 };
    await expect(consoleChat()).rejects.toThrow();
  });
});
