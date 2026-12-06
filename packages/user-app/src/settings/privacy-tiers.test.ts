import { describe, expect, it } from "vitest";

import { describePrivacy, privacyAccount } from "./privacy-tiers";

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
      expect(first(retains, false)).toContain("your API key identifies you");
    }
    expect(first(false, false)).toContain("an hour after its last message");
    expect(first(true, false)).toContain("until you delete it");
  });

  it("changes only the first tier", () => {
    expect(describePrivacy(false, false).tiers.slice(1)).toEqual(describePrivacy(false).tiers.slice(1));
  });

  it("speaks to the person using this instance, and leaves other ways of running it to the API", () => {
    const account = privacyAccount(false);
    expect([account.here.instance, account.here.compute]).toEqual(["Instance operator", "GPU operator"]);
    expect(account.here.lead).toContain("who runs this app");
    expect(privacyAccount(false, false).here.lead).toContain("who runs this service");
    expect(JSON.stringify(account)).not.toMatch(/own instance|own compute|Verified/);
    const tiers = describePrivacy(false).tiers;
    expect(tiers.map((tier) => tier.name)).toEqual(["On this instance", "Your own instance", "Verified compute", "Your own compute"]);
    expect(tiers[2]!.status).toBe("Planned, not available");
  });

  it("shows the GPU operator the job and nothing else, and never hides anything from the instance", () => {
    for (const app of [true, false]) {
      const { rows } = privacyAccount(true, app).here;
      expect(rows.every((row) => row.instance === "sees")).toBe(true);
      expect(rows.filter((row) => row.compute !== "hidden").map((row) => row.label)).toEqual([app ? "Your prompts and results" : "Your requests and results"]);
    }
  });

  it("marks a conversation as held for an hour unless the operator keeps chats", () => {
    for (const app of [true, false]) {
      expect(privacyAccount(false, app).here.rows[2]!.instance).toBe("hour");
      expect(privacyAccount(true, app).here.rows[2]!.instance).toBe("sees");
    }
  });

  it("says where conversations end up in the table too", () => {
    const hint = (retains: boolean, app: boolean) => privacyAccount(retains, app).here.rows[2]!.hint;
    expect(hint(false, true)).toBe("Only on your device after an hour");
    expect(hint(true, true)).toBe("Kept on the server until you delete them");
    expect(hint(false, false)).toBe("Forgotten after an hour");
    expect(privacyAccount(false, false).here.rows.map((row) => `${row.label} ${row.hint} ${row.detail}`).join(" ")).not.toMatch(/device|library|signed in/);
  });

  it("keeps the reasons behind each answer, a tap away", () => {
    const [who, job, chats] = privacyAccount(false).here.rows;
    expect(who!.detail).toContain("identity is removed before a job leaves the instance");
    expect(job!.detail).toContain("nothing else you've done");
    expect(chats!.detail).toContain("so the agent can carry on");
    expect(privacyAccount(true).here.rows[2]!.detail).toContain("from any device");
  });

  it("never implies a compute operator has agreed to keep nothing", () => {
    expect(privacyAccount(true).here.caution).toContain("not bound by a no-retention agreement");
    expect(describePrivacy(true).tiers[0]!.compute_sees).toContain("not bound by a no-retention agreement");
  });
});
