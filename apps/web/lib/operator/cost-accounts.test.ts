import { describe, expect, it } from "vitest";

import { costAccounts } from "./cost-accounts";

const actors = [
  { actor_id: "ines", last_seen_at: "2026-12-01T00:00:00Z" },
  { actor_id: "new", last_seen_at: null },
  { actor_id: "sam", last_seen_at: "2026-12-14T00:00:00Z" },
  { actor_id: "cus_1", last_seen_at: "2026-12-10T00:00:00Z" },
  { actor_id: "shared-key-1", last_seen_at: "2026-12-05T00:00:00Z" },
];
const customers = [{ id: "cus_1", last_used_at: "2026-12-10T00:00:00Z" }];
const ids = (by: "customer" | "team", team: string[] | null) => costAccounts(by, actors, customers, team).map(({ id }) => id);

describe("whose costs a view of Costs reads", () => {
  it("keeps the team apart from the customers a backend made, the latest used first", () => {
    expect(ids("team", null)).toEqual(["sam", "shared-key-1", "ines", "new"]);
    expect(ids("customer", null)).toEqual(["cus_1"]);
  });

  it("keeps those who run the instance, and its shared keys, apart from the customers who sign in", () => {
    expect(ids("customer", ["sam"])).toEqual(["cus_1", "ines", "new"]);
    expect(ids("team", ["sam"])).toEqual(["sam", "shared-key-1"]);
  });
});
