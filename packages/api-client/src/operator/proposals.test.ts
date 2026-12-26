import { describe, expect, it } from "vitest";

import { PROPOSALS, PROPOSAL_CHANGES, proposalInPublic } from "./proposals";

describe("what an agent on the team can propose", () => {
  it("is never about keys, the team, funding or the instance's settings", () => {
    expect([...new Set(PROPOSAL_CHANGES.map((change) => PROPOSALS[change].needs))]).toEqual(["switch_capability", "set_pricing", "suspend_account", "adjust_account", "cancel_job"]);
  });

  it("is said in words that read on from the agent's name", () => {
    expect(PROPOSALS.add_credit.asks("Sam Whitfield", 20)).toBe("add $20.00 to Sam Whitfield");
    expect(PROPOSALS.set_markup.asks("Text to image", 1.4)).toBe("set the markup on Text to image to 1.4");
  });

  it("names nobody where it leaves the console", () => {
    expect(proposalInPublic({ change: "suspend_account", amount: null })).toBe("suspend an account");
    expect(proposalInPublic({ change: "add_credit", amount: 20 })).toBe("add $20.00 to an account");
    expect(proposalInPublic({ change: "switch_model_off", amount: null })).toBe("switch off a model");
  });
});
