import { readFileSync } from "node:fs";

import type { OperatorAuditEntry } from "@livepeer/api-client";
import type { Named } from "@livepeer/console";
import { describe, expect, it } from "vitest";

import { folded } from "../../../../packages/console/src/components/activity";
import { OPERATIONS } from "../public-api/operations";
import { readActivitySearch } from "./activity-filter";
import { ACTIVITY_WORDS, operationsOf, storyOf } from "./activity-words";
import { momentsOf } from "./list-filter";
import { activityHref } from "./list-href";

const NAMES = new Map<string, Named>([
  ["key_1", { name: "Test", href: "/console/api" }],
  ["key_2", { name: "Old site" }],
  ["grt_1", { name: "Main fund", href: "/console/funding" }],
  ["usr_ada", { name: "Ada" }],
  ["kling", { name: "Kling 2.5" }],
  ["plan_pro", { name: "Pro" }],
  ["tag_1", { name: "Night watch" }],
]);
let wrote = 0;
const entry = (operation: string, target: string | null, detail: string | null, extra: Partial<OperatorAuditEntry> = {}): OperatorAuditEntry => ({ id: `aud_${++wrote}`, at: "2026-12-27T15:00:00.000Z", event: "change", user_id: "usr_sam", user_name: "Sam", device_id: null, device_name: null, operation, target, detail, ...extra });
const told = (operation: string, target: string | null, detail: string | null, extra: Partial<OperatorAuditEntry> = {}): string => {
  const story = storyOf(entry(operation, target, detail, extra), NAMES);
  return [story.who.name, ...story.said.map((part) => (typeof part === "string" ? part : part.name))].join(" ").replace(/\s+/g, " ").replace(" ’", "’").replace(" ,", ",");
};

describe("a change as a sentence", () => {
  it.each([
    ["fundGrant", "grt_1", "$2.00 of funding added.", "Sam added $2.00 to Main fund"],
    ["addToSharedApiKey", "key_1", "$4.00 of budget added.", "Sam added $4.00 to the key Test"],
    ["createSharedApiKey", "Test", "Key made with a budget of $2.00.", "Sam made the key Test with a budget of $2.00"],
    ["revokeSharedApiKey", "key_2", "Key revoked.", "Sam revoked the key Old site"],
    ["changeSharedApiKey", "key_2", "Key changed.", "Sam changed the key Old site"],
    ["replaceSharedApiKey", "key_2", "Key replaced.", "Sam replaced the key Old site"],
    ["setKeyRules", null, "Rules saved: up to $50 a month; 90 days at most; every model.", "Sam changed the rules for personal keys"],
    ["testKeyNotices", "key_1", "Test sent.", "Sam sent a test notice for the key Test"],
    ["setNewAccounts", null, "New people start with $2.00.", "Sam set new people to start with $2.00"],
    ["createGrant", null, "Fund added: Films, $1,250.00.", "Sam added the fund Films with $1,250.00"],
    ["topUpUser", "usr_ada", "$5.00 of credit added.", "Sam added $5.00 to Ada"],
    ["operator_top_up_user", "usr_ada", "$5.00", "Sam added $5.00 to Ada"],
    ["assignPlan", "usr_ada", "Plan changed to plan_pro.", "Sam moved Ada to the plan Pro"],
    ["operator_assign_plan", "usr_ada", "plan plan_pro", "Sam moved Ada to the plan Pro"],
    ["assignPlan", "usr_ada", "Plan taken away.", "Sam took Ada off their plan"],
    ["setUserStatus", "usr_ada", "Account suspended.", "Sam suspended Ada"],
    ["operator_set_user_status", "usr_ada", "active", "Sam resumed Ada"],
    ["updateCapability", "kling", "Switched off.", "Sam switched off Kling 2.5"],
    ["updateCapability", "kling", "Markup 1.4.", "Sam set the markup on Kling 2.5 to 1.4"],
    ["operator_set_capability", "kling", "switched on, markup 1.4", "Sam switched on Kling 2.5 and set its markup to 1.4"],
    ["saveInstanceSettings", null, "Changed sign-up to open, MCP server off.", "Sam changed sign-up to open, MCP server off"],
    ["operator_create_invitation", "inv_1", "member", "Sam invited someone to the team as a member"],
    ["accept_operator_invitation", "inv_1", "owner", "Sam joined the team as an owner"],
    ["operator_set_operator_role", "usr_ada", "viewer", "Sam made Ada a viewer"],
    ["operator_remove_operator", "usr_sam", "left", "Sam left the team"],
    ["operator_create_person_invitation", "pin_1", "5", "Sam made a link for new people, for up to 5 people"],
    ["operator_add_team_agent", "tag_1", "Night watch: key for 90 days", "Sam added the agent Night watch to the team"],
    ["operator_set_team_agent_status", "tag_gone", "Old hand: paused", "Sam paused Old hand"],
    ["operator_remove_team_agent", "tag_gone", "Old hand", "Sam removed the agent Old hand from the team"],
    ["operator_approve_proposal", "kling", "Night watch: approved to switch off a model", "Sam approved Night watch’s request to switch off Kling 2.5"],
    ["decline_proposal", "usr_ada", "Night watch: declined to add $20.00 to an account", "Sam declined Night watch’s request to add $20.00 to Ada"],
    ["agent_change", "kling", "switched off a model", "Sam switched off Kling 2.5"],
    ["setOperatorBlocked", "https://gpu.example.test:8935", "GPU operator blocked.", "Sam blocked the GPU operator gpu.example.test:8935"],
    ["addDestination", null, "Alerts also go to Slack.", "Sam sent the team’s alerts to Slack too"],
  ])("%s to %s, %s", (operation, target, detail, sentence) => expect(told(operation, target, detail)).toBe(sentence));

  it("says what was tried and why it failed, never that it was done", () => {
    const failed = storyOf(entry("fundGrant", "grt_1", "failed: The provider didn't answer"), NAMES);
    expect(failed.said).toEqual(["tried to add money to ", { name: "Main fund", href: "/console/funding" }]);
    expect(failed.failed).toBe("The provider didn’t answer.");
    expect(told("agent_change", "kling", "failed: switch off a model")).toBe("Sam tried to switch off Kling 2.5");
    expect(told("operator_approve_proposal", "kling", "failed: Night watch: approved to switch off a model")).toBe("Sam tried to approve Night watch’s request to switch off Kling 2.5");
  });

  it("puts no id in a sentence, and keeps it for whoever opens it", () => {
    for (const operation of Object.keys(ACTIVITY_WORDS)) {
      if (ACTIVITY_WORDS[operation]?.byName) continue;
      for (const detail of [null, "Done.", "failed: it didn't go through"]) {
        const story = storyOf(entry(operation, "id_nobody_knows", detail), new Map());
        expect(JSON.stringify(story.said), operation).not.toContain("id_nobody_knows");
        expect(JSON.stringify(story.said), operation).not.toMatch(/ {2}|undefined|null/);
        expect(story.target).toBe("id_nobody_knows");
      }
    }
  });

  it("marks what an agent did as an agent's", () => {
    expect(storyOf(entry("operator_cancel_job", "job_1", "Job cancelled.", { user_id: "tag_1" }), NAMES).who.agent).toBe(true);
    expect(storyOf(entry("cancelJob", "job_1", "Job cancelled."), NAMES).who.agent).toBe(false);
  });

  it("marks an agent's change by what it was to", () => {
    expect(storyOf(entry("agent_change", "kling", "switched off a model"), NAMES).kind).toBe("service");
    expect(storyOf(entry("operator_approve_proposal", "usr_ada", "Night watch: approved to add $20.00 to an account"), NAMES).kind).toBe("money");
    expect(operationsOf(["agents"])).toEqual(expect.arrayContaining(["agent_change", "operator_approve_proposal"]));
  });

  it("gives a change it has no words for no kind's mark, since no kind finds it", () => {
    expect(storyOf(entry("renamed_long_ago", null, null), NAMES).kind).toBeNull();
  });

  it("has words for every change the console and the API make", () => {
    const inConsole = [...readFileSync(new URL("actions.ts", import.meta.url), "utf8").matchAll(/= change\("(\w+)"/g)].map(([, name]) => name as string);
    expect(inConsole.length).toBeGreaterThan(50);
    // What someone does about their own phone's alerts, and what agents post, is no change to the instance.
    const notChanges = new Set(["operator_set_alerts", "operator_test_alert", "operator_post_finding", "operator_claim_job", "operator_release_job"]);
    const inApi = OPERATIONS.filter(({ operator, method, name }) => operator && method !== "GET" && !notChanges.has(name)).map(({ name }) => name);
    expect([...inConsole, ...inApi].filter((name) => !Object.hasOwn(ACTIVITY_WORDS, name))).toEqual([]);
  });
});

describe("repeats", () => {
  const dayOf = (at: string) => at.slice(0, 10);
  const revoked = (target: string, extra: Partial<OperatorAuditEntry> = {}) => storyOf(entry("revokeSharedApiKey", target, "Key revoked.", extra), NAMES);

  it("tells the same thing done several times in a row as one", () => {
    const [one, ...rest] = folded([revoked("key_1"), revoked("key_2")], dayOf);
    expect(rest).toEqual([]);
    expect(one?.story.said).toEqual(["revoked 2 keys"]);
    expect(one?.each?.map(({ about }) => about?.name)).toEqual(["Test", "Old site"]);
  });

  it("keeps apart another person's, another day's, one that failed, and any with an amount", () => {
    expect(folded([revoked("key_1"), revoked("key_2", { user_id: "usr_ada", user_name: "Ada" })], dayOf)).toHaveLength(2);
    expect(folded([revoked("key_1"), revoked("key_2", { at: "2026-12-26T15:00:00.000Z" })], dayOf)).toHaveLength(2);
    expect(folded([revoked("key_1"), revoked("key_2", { detail: "failed: no" })], dayOf)).toHaveLength(2);
    const added = () => storyOf(entry("fundGrant", "grt_1", "$2.00 of funding added."), NAMES);
    expect(folded([added(), added()], dayOf)).toHaveLength(2);
  });
});

describe("narrowing the record", () => {
  it("keeps what was chosen in the address, and reads it back", () => {
    const filter = { kinds: ["money", "keys"] as const, people: ["usr_sam", "tag_1"], when: { from: "2026-12-01", to: "2026-12-15" } };
    const href = activityHref(filter);
    expect(href).toBe("/console/activity?kind=money&kind=keys&person=usr_sam&person=tag_1&from=2026-12-01&to=2026-12-15");
    const search = new URL(href, "http://instance.test").searchParams;
    expect(readActivitySearch({ kind: search.getAll("kind"), person: search.getAll("person"), from: "2026-12-01", to: "2026-12-15" })).toEqual(filter);
    expect(activityHref({ kinds: [], people: [], when: "any" })).toBe("/console/activity");
  });

  it("passes over what isn't a choice, and turns days picked backwards round", () => {
    expect(readActivitySearch({ kind: ["money", "secrets"], when: "ages", from: "2026-02-31" })).toEqual({ kinds: ["money"], people: [], when: "any" });
    expect(readActivitySearch({ from: "2026-12-15", to: "2026-12-01" }).when).toEqual({ from: "2026-12-01", to: "2026-12-15" });
  });

  it("counts days by the reader's clock, with all of the last one", () => {
    const now = new Date("2026-12-27T20:00:00Z");
    expect(momentsOf("any", "America/New_York", now)).toEqual({});
    expect(momentsOf("today", "America/New_York", now)).toEqual({ from: "2026-12-27T05:00:00.000Z" });
    expect(momentsOf("week", "America/New_York", now)).toEqual({ from: "2026-12-21T05:00:00.000Z" });
    expect(momentsOf({ from: "2026-12-01", to: "2026-12-01" }, "America/New_York", now)).toEqual({ from: "2026-12-01T05:00:00.000Z", until: "2026-12-02T05:00:00.000Z" });
    expect(momentsOf({ from: null, to: "2026-12-31" }, "America/New_York", now)).toEqual({ until: "2027-01-01T05:00:00.000Z" });
  });

  it("gives each change one kind", () => {
    expect(operationsOf(["keys"])).toContain("revokeSharedApiKey");
    expect(operationsOf(["keys"])).not.toContain("fundGrant");
  });
});

describe("the API's record of changes", () => {
  const list = OPERATIONS.find(({ name }) => name === "operator_list_audit");
  const asked: unknown[] = [];
  const context = { operator: {}, audit: { list: async (_limit: number, wanted: unknown) => (asked.push(wanted), []) } } as unknown as Parameters<NonNullable<typeof list>["run"]>[0];
  const run = async (input: Record<string, unknown>) => list?.run(context, input);

  it("takes a kind and a span of time", async () => {
    await run({ kind: "keys", from: "2026-12-26T00:00:00-05:00" });
    expect(asked.at(-1)).toEqual({ only: "changes", operations: operationsOf(["keys"]), from: "2026-12-26T05:00:00.000Z" });
  });

  it("refuses a kind there isn't, a kind of what phones did, and a day it can't read", async () => {
    for (const input of [{ kind: "key" }, { kind: "keys", only: "phones" }, { from: "nope" }]) await expect(run(input)).rejects.toMatchObject({ status: 400 });
  });
});
