import type { InstanceConfig } from "@livepeer/config";
import { spendStanding, type OwnJob } from "@livepeer/api-client";
import { describe, expect, it, vi } from "vitest";

import { isCurrent } from "../../../../packages/operator-console/src/shell/admin-nav";

vi.mock("server-only", () => ({}));

import { setupSteps, todayOf } from "./home";

const config = { name: "Test", surfaces: { app: false, console: true, api: true, mcp: true }, payments: { mode: "owner" } } as InstanceConfig;
const usd = (amount: string) => ({ amount, currency: "USD" });
const fund = (funded: string, spent: string) => ({ funded: usd(funded), spent: usd(spent) });

describe("Home", () => {
  it("lists what a new instance needs, and nothing once it is in use", () => {
    const steps = (input: Partial<Parameters<typeof setupSteps>[0]>) => setupSteps({ config, health: { ready: true }, grants: [], keys: [], ranAnything: false, customers: null, ...input }).map((step) => step.done);
    expect(steps({})).toEqual([true, false, false, false]);
    expect(steps({ grants: [fund("50", "0")] })).toEqual([true, true, false, false]);
    expect(steps({ grants: [fund("50", "0")], ranAnything: true })).toEqual([true, true, true, true]);
    expect(steps({ health: { ready: false } })[0]).toBe(false);
    // Funding that couldn't be read isn't said to be missing.
    expect(steps({ grants: null })[1]).toBe(true);
  });

  it("adds prices and people for an instance that sells, until someone can join", () => {
    const sells = (signUp: "open" | "invite", app: boolean, perApp = {}) => ({ ...config, surfaces: { ...config.surfaces, app }, auth: { signUp }, payments: { mode: "merchant" }, pricing: { markup: { perApp } } }) as InstanceConfig;
    const selling = (config: InstanceConfig, customers: boolean) => setupSteps({ config, health: { ready: true }, grants: [], keys: [], ranAnything: false, customers }).slice(4).map((step) => [step.title, step.done]);
    expect(selling(sells("invite", true), false)).toEqual([["Set your prices", false], ["Let people join", false]]);
    expect(selling(sells("invite", true, { "text-to-video": 1.5 }), false)).toEqual([["Set your prices", true], ["Let people join", false]]);
    // Whoever is open, or has customers already, is past both.
    expect(selling(sells("open", true), false).map(([, done]) => done)).toEqual([true, true]);
    expect(selling(sells("invite", true), true).map(([, done]) => done)).toEqual([true, true]);
    expect(selling(sells("invite", false), false)[1]).toEqual(["Add your first customer", false]);
  });

  it("says whether there is enough left to go on", () => {
    expect(spendStanding([fund("100", "40")])).toEqual({ left_usd: 60, funded_usd: 100, state: "active" });
    expect(spendStanding([fund("100", "90")])).toEqual({ left_usd: 10, funded_usd: 100, state: "at_risk" });
    expect(spendStanding([fund("100", "90")], 5)).toEqual({ left_usd: 10, funded_usd: 100, state: "active" });
    expect(spendStanding([fund("100", "100")])).toEqual({ left_usd: 0, funded_usd: 100, state: "blocked" });
    expect(spendStanding([])).toEqual({ left_usd: 0, funded_usd: 0, state: "blocked" });
  });

  it("adds up a person's own day, leaving out what isn't final and what was yesterday", () => {
    const now = Date.parse("2026-12-15T12:00:00Z");
    const job = (created_at: string, state: OwnJob["state"], cost_usd: string | null): OwnJob => ({ id: created_at, app: "text-to-video", state, cost_usd, created_at, started_at: null, completed_at: null });
    expect(todayOf([job("2026-12-15T11:00:00Z", "running", null), job("2026-12-15T01:00:00Z", "failed", "0.4"), job("2026-12-14T23:59:00Z", "succeeded", "9")], now)).toEqual({ spent: 0.4, jobs: 2, failed: 1 });
  });
});

describe("where the admin's navigation says you are", () => {
  it("is on Home at its own address only, and on an entry at every page under it", () => {
    expect(isCurrent("/admin/jobs", { page: "home", href: "/admin" })).toBe(false);
    expect(isCurrent("/admin", { page: "home", href: "/admin" })).toBe(true);
    expect(isCurrent("/admin/team/usr_1", { page: "team", href: "/admin/team" })).toBe(true);
  });
});
