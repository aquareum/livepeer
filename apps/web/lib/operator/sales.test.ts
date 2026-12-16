import { describe, expect, it } from "vitest";

import { customersOf, knowsSales } from "./sales";

const config = (mode: "owner" | "merchant", app: boolean) => ({ payments: { provider: "batteries" as const, mode }, surfaces: { app, console: true, api: true, mcp: true }, auth: { signUp: app ? ("open" as const) : ("invite" as const) } }) as Parameters<typeof knowsSales>[0];
const provider = (customers: boolean) => ({ features: { customers } }) as Parameters<typeof knowsSales>[1];

describe("what an instance can say it sold", () => {
  it("is something where customers sign in, or a provider keeps them, and never where the owner pays", () => {
    expect(knowsSales(config("merchant", true), provider(false))).toBe(true);
    expect(knowsSales(config("merchant", false), provider(true))).toBe(true);
    expect(knowsSales(config("merchant", false), provider(false))).toBe(false);
    expect(knowsSales(config("owner", true), provider(true))).toBe(false);
  });

  it("leaves the team out where customers sign in, and counts only a backend's customers elsewhere", () => {
    expect(customersOf(true, ["sam"], [{ id: "cus_1" }])).toEqual({ except: ["sam"] });
    expect(customersOf(false, ["sam"], [{ id: "cus_1" }])).toEqual({ only: ["cus_1"] });
  });
});
