import { describe, expect, it } from "vitest";

import { AGENT_CHANGES, PERMISSION_KINDS, PROPOSALS, PROPOSAL_CHANGES, onItsOwn, permissionWords, permissionsWith, proposalInPublic } from "./proposals";

describe("what an agent on the team can propose", () => {
  it("is never about keys, the team, funding or the instance's settings", () => {
    expect(PROPOSAL_CHANGES.filter((change) => !AGENT_CHANGES.includes(change))).toEqual(["restart_program"]);
    expect(onItsOwn(permissionsWith([]), PROPOSALS.restart_program.kind)).toBe(0);
    expect([...new Set(AGENT_CHANGES.map((change) => PROPOSALS[change].needs))]).toEqual(["switch_capability", "set_pricing", "suspend_account", "adjust_account", "cancel_job"]);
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

describe("what an owner lets an agent do", () => {
  it("asks first about every kind that wasn't chosen, or was chosen wrongly", () => {
    expect(permissionsWith([]).map(({ kind, mode }) => [kind, mode])).toEqual(PERMISSION_KINDS.map((kind) => [kind, "asks"]));
    const given = permissionsWith([{ kind: "models", mode: "own", per_day: 5 }, { kind: "prices", mode: "own", per_day: 5 }, { kind: "credit", mode: "own", per_day: 9999 }]);
    expect(PERMISSION_KINDS.map((kind) => onItsOwn(given, kind)).filter(Boolean)).toEqual([5]);
    expect(onItsOwn(given, "models")).toBe(5);
  });

  it("covers every change an agent can propose, and is said in a few words", () => {
    expect(new Set(AGENT_CHANGES.map((change) => PROPOSALS[change].kind))).toEqual(new Set(PERMISSION_KINDS));
    expect([permissionWords({ kind: "models", mode: "asks", per_day: null }), permissionWords({ kind: "credit", mode: "own", per_day: 20 }), permissionWords({ kind: "jobs", mode: "never", per_day: null })]).toEqual(["Asks first", "On its own, $20 a day", "Never"]);
  });
});
