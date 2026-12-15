import { describe, expect, it } from "vitest";

import { costAccounts } from "./cost-accounts";

const actors = [
  { actor_id: "ines", last_seen_at: "2026-12-01T00:00:00Z" },
  { actor_id: "new", last_seen_at: null },
  { actor_id: "sam", last_seen_at: "2026-12-14T00:00:00Z" },
  { actor_id: "cus_1", last_seen_at: "2026-12-10T00:00:00Z" },
];
const customers = [{ id: "cus_1", last_used_at: "2026-12-10T00:00:00Z" }];
const ids = (by: "customer" | "team", teamOnly: boolean) => costAccounts(by, actors, customers, teamOnly).map(({ id }) => id);

describe("whose costs a view of Costs reads", () => {
  it("keeps the team apart from the customers a backend made, the latest used first", () => {
    expect(ids("team", true)).toEqual(["sam", "ines", "new"]);
    expect(ids("customer", true)).toEqual(["cus_1"]);
  });

  it("counts everyone once where the people who sign up are customers too", () => {
    expect(ids("customer", false)).toEqual(["sam", "cus_1", "ines", "new"]);
  });
});
