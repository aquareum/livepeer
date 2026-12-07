import { describe, expect, it } from "vitest";

import { describePrivacy, privacyAccount } from "./privacy-tiers";

const first = (app?: boolean) => describePrivacy(app).tiers[0]!;

describe("who can see a job", () => {
  it("says the instance keeps conversations on its servers, with or without the app", () => {
    expect(first().instance_sees).toContain("Keeps your conversations on its servers");
    expect(first(false).instance_sees).toContain("on its servers until you delete it");
    expect(describePrivacy().retains_chats).toBe(true);
    expect(describePrivacy(false).retains_chats).toBe(true);
  });

  it("never says a conversation is held for an hour or lives only on a device", () => {
    for (const app of [true, false]) {
      const said = JSON.stringify([describePrivacy(app), privacyAccount(app)]);
      expect(said).not.toMatch(/an hour|1 hour|your device only|on your device/);
    }
  });

  it("says nothing of a device or a library where there is no app, and stays true of an API call", () => {
    expect(first(false).instance_sees).not.toMatch(/your device|any device|library/);
    expect(first(false).instance_sees).toContain("through the API");
    expect(first(false).instance_sees).toContain("your API key identifies you");
    expect(privacyAccount(false).here.rows.map((row) => `${row.label} ${row.hint} ${row.detail}`).join(" ")).not.toMatch(/device|library|signed in/);
  });

  it("changes only the first tier between an instance with the app and one without", () => {
    expect(describePrivacy(false).tiers.slice(1)).toEqual(describePrivacy().tiers.slice(1));
  });

  it("speaks to the person using this instance, and leaves other ways of running it to the API", () => {
    const account = privacyAccount();
    expect([account.here.instance, account.here.compute]).toEqual(["Instance operator", "GPU operator"]);
    expect(account.here.lead).toContain("The instance operator runs this app.");
    expect(privacyAccount(false).here.lead).toContain("The instance operator runs this service.");
    expect(JSON.stringify(account)).not.toMatch(/own instance|own compute|Verified/);
    const tiers = describePrivacy().tiers;
    expect(tiers.map((tier) => tier.name)).toEqual(["On this instance", "Your own instance", "Verified compute", "Your own compute"]);
    expect(tiers[2]!.status).toBe("Planned, not available");
  });

  it("shows the GPU operator the job and nothing else, and never hides anything from the instance", () => {
    for (const app of [true, false]) {
      const { rows } = privacyAccount(app).here;
      expect(rows.every((row) => row.instance === "sees")).toBe(true);
      // With the app, the few memories that go with a message reach the GPU operator as part of the job.
      expect(rows.filter((row) => row.compute !== "hidden").map((row) => row.label)).toEqual(app ? ["Your prompts and results", "What the agent remembers"] : ["Your requests and results"]);
    }
  });

  it("says memories are kept in the browser, and that both parties see the few sent and keep none", () => {
    const row = privacyAccount(true).here.rows.find((entry) => entry.label === "What the agent remembers");
    expect(row).toMatchObject({ hint: "Kept in this browser, not on the server", instance: "sees", compute: "sees" });
    expect(row?.detail).toContain("keep none of them");
    expect(describePrivacy(true).tiers[0]?.instance_sees).toContain("The memories themselves stay in the browser or on the phone they were made on.");
    expect(describePrivacy(false).tiers[0]?.instance_sees).not.toContain("memories");
  });

  it("says in the table that conversations are kept on the server until deleted", () => {
    for (const app of [true, false]) {
      const row = privacyAccount(app).here.rows[2]!;
      expect(row.hint).toBe("Kept on the server until you delete them");
      expect(row.instance).toBe("sees");
    }
  });

  it("keeps the reasons behind each answer, a tap away", () => {
    const [who, job, chats] = privacyAccount().here.rows;
    expect(who!.detail).toContain("identity is removed before a job leaves the instance");
    expect(job!.detail).toContain("nothing else you've done");
    expect(chats!.detail).toContain("from any device");
  });

  it("never implies a compute operator has agreed to keep nothing", () => {
    expect(privacyAccount().here.caution).toContain("not bound by a no-retention agreement");
    expect(first().compute_sees).toContain("not bound by a no-retention agreement");
  });
});
