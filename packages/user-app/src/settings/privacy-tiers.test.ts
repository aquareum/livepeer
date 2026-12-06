import { describe, expect, it } from "vitest";

import { describePrivacy } from "./privacy-tiers";

const first = (retains: boolean, app?: boolean) => describePrivacy(retains, app).tiers[0]!.instance_sees;

describe("who can see a job", () => {
  it("says where conversations are kept, by what the operator set, where there is a user app", () => {
    expect(first(false)).toContain("kept on your device");
    expect(first(true)).toContain("from any device");
    expect(describePrivacy(true).retains_chats).toBe(true);
  });

  it("says nothing of a device where there is no app, and stays true of an API call", () => {
    for (const retains of [false, true]) {
      expect(first(retains, false)).not.toMatch(/your device|any device|library/);
      expect(first(retains, false)).toContain("through the API");
      expect(first(retains, false)).toContain("a key is yours");
    }
    expect(first(false, false)).toContain("an hour after its last message");
    expect(first(true, false)).toContain("until you delete it");
  });

  it("changes only the first tier", () => {
    expect(describePrivacy(false, false).tiers.slice(1)).toEqual(describePrivacy(false).tiers.slice(1));
  });
});
