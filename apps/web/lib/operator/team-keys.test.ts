import { describe, expect, it } from "vitest";

import { teamKeys } from "./team-keys";

describe("the keys on the admin's API page", () => {
  const keys = [{ user_id: "usr_owner" }, { user_id: "usr_customer" }];

  it("leaves out customers' where people sign up as customers, and nobody's anywhere else", () => {
    expect(teamKeys(keys, ["usr_owner"])).toEqual([{ user_id: "usr_owner" }]);
    expect(teamKeys(keys, null)).toEqual(keys);
  });
});
