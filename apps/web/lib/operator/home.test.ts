import type { InstanceConfig } from "@livepeer/config";
import type { OwnJob } from "@livepeer/api-client";
import { describe, expect, it, vi } from "vitest";

import { isCurrent } from "../../../../packages/console/src/shell/admin-nav";
import { lasting } from "../../../../packages/console/src/components/format";

vi.mock("server-only", () => ({}));

import { setupSteps, todayOf } from "./home";

const config = { name: "Test", surfaces: { app: false, console: true, api: true, mcp: true }, payments: { mode: "owner" } } as InstanceConfig;
const usd = (amount: string) => ({ amount, currency: "USD" });
const fund = (funded: string, spent: string) => ({ funded: usd(funded), spent: usd(spent) });

const steps = (input: Partial<Parameters<typeof setupSteps>[0]> = {}) => setupSteps({ config, health: { ready: true }, grants: [], ranAnything: false, customers: null, newPeople: null, clearinghouse: null, ...input });
const standing = (input?: Partial<Parameters<typeof setupSteps>[0]>) => steps(input).map((step) => [step.title, step.done]);

describe("Home", () => {
  it("asks a new instance for two things, and nothing once it is in use", () => {
    expect(standing()).toEqual([["Set up payments", false], ["Run your first job", false]]);
    expect(standing({ grants: [fund("50", "0")] })).toEqual([["Set up payments", true], ["Run your first job", false]]);
    expect(standing({ grants: [fund("50", "0")], ranAnything: true }).every(([, done]) => done)).toBe(true);
    // Funding that couldn't be read isn't said to be missing.
    expect(steps({ grants: null })[0]?.done).toBe(true);
  });

  it("puts the engine first while it isn't answering, and says nothing of it otherwise", () => {
    expect(standing({ health: { ready: false } })[0]).toEqual(["Start the engine", false]);
    expect(standing()).toHaveLength(2);
  });

  it("sends whoever has no clearinghouse to setting one up, whatever funds there are to show", () => {
    expect(steps({ grants: [fund("50", "0")], newPeople: true, clearinghouse: { begun: false } })[0]).toMatchObject({ done: false, href: "/console/funding/clearinghouse", action: "Set up" });
    expect(steps({ clearinghouse: { begun: true } })[0]?.action).toBe("Continue");
  });

  it("isn't done with payments until people have a budget, where the instance gives one", () => {
    const payments = (newPeople: boolean | null, ranAnything = false) => steps({ grants: [fund("50", "0")], newPeople, ranAnything })[0];
    expect(payments(null)?.done).toBe(true);
    expect(payments(false)).toMatchObject({ done: false, href: "/console/funding", action: "Choose amount" });
    expect(payments(true)?.done).toBe(true);
    // One that runs its jobs with shared keys has people in no need of a budget.
    expect(payments(false, true)?.done).toBe(true);
  });

  it("adds prices and people for an instance that sells, until someone can join", () => {
    const sells = (signUp: "open" | "invite", app: boolean, perApp = {}) => ({ ...config, surfaces: { ...config.surfaces, app }, auth: { signUp }, payments: { mode: "merchant" }, pricing: { markup: { perApp } } }) as InstanceConfig;
    const selling = (config: InstanceConfig, customers: boolean) => standing({ config, customers }).slice(2);
    expect(selling(sells("invite", true), false)).toEqual([["Set your prices", false], ["Let people join", false]]);
    expect(selling(sells("invite", true, { "text-to-video": 1.5 }), false)).toEqual([["Set your prices", true], ["Let people join", false]]);
    // Whoever is open, or has customers already, is past both.
    expect(selling(sells("open", true), false).map(([, done]) => done)).toEqual([true, true]);
    expect(selling(sells("invite", true), true).map(([, done]) => done)).toEqual([true, true]);
    expect(selling(sells("invite", false), false)[1]).toEqual(["Add your first customer", false]);
  });

  it("says how long the funding lasts in words, never longer than it would", () => {
    expect([0.4, 1.2, 6.9, 13.9, 14, 52.7, 61, 364, 365].map(lasting)).toEqual(["less than a day", "about 1 day", "about 6 days", "about 13 days", "about 2 weeks", "about 7 weeks", "about 2 months", "about 11 months", "over a year"]);
  });

  it("adds up a person's own day, leaving out what isn't final and what was yesterday", () => {
    const now = Date.parse("2026-12-15T12:00:00Z");
    const job = (created_at: string, state: OwnJob["state"], cost_usd: string | null): OwnJob => ({ id: created_at, app: "text-to-video", state, cost_usd, created_at, started_at: null, completed_at: null });
    expect(todayOf([job("2026-12-15T11:00:00Z", "running", null), job("2026-12-15T01:00:00Z", "failed", "0.4"), job("2026-12-14T23:59:00Z", "succeeded", "9")], now)).toEqual({ spent: 0.4, jobs: 2, failed: 1 });
  });
});

describe("where the admin's navigation says you are", () => {
  it("is on Home at its own address only, and on an entry at every page under it", () => {
    expect(isCurrent("/console/jobs", { page: "home", href: "/console" })).toBe(false);
    expect(isCurrent("/console", { page: "home", href: "/console" })).toBe(true);
    expect(isCurrent("/console/team/usr_1", { page: "team", href: "/console/team" })).toBe(true);
  });
});
