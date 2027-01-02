import { memoryWorkspaceJobs, monthStart, startedIn, type WorkspaceJob, type WorkspaceJobStore } from "@livepeer/api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { emptyDatabase, testDatabase, useTestDatabase } from "../data/testing";
import { postgresWorkspaceJobs } from "./jobs";
import { postgresWorkspaces } from "./postgres";

vi.mock("server-only", () => ({}));

const NOW = Date.parse("2027-01-15T12:00:00Z");
const counted = { since: monthStart(NOW), creditsPerUsd: 100 };
const made = (id: string, more: Partial<WorkspaceJob> = {}): WorkspaceJob => ({ ...startedIn({ id, job_id: null, workspace_id: "wsp", user_id: "usr_ada", key_id: null, app: "text-to-image", credits: 10 }, NOW), ...more });

useTestDatabase();

/** A workspace with Ada and Ben in it. */
async function inPostgres(): Promise<{ store: WorkspaceJobStore; id: string }> {
  await emptyDatabase();
  const people = postgresWorkspaces(testDatabase(), "a".repeat(32));
  const { id } = await people.create({ name: "North", ownerId: "usr_ada", paidBy: "instance" });
  await people.seat(id, { id: "usr_ben", name: "Ben" }, "member");
  return { store: postgresWorkspaceJobs(testDatabase()), id };
}

describe.each([
  ["Postgres", inPostgres],
  ["memory", async () => ({ store: memoryWorkspaceJobs({ wsp: ["usr_ada", "usr_ben"] }), id: "wsp" })],
])("a workspace's jobs over %s", (_, open) => {
  let store: WorkspaceJobStore;
  let workspace_id: string;
  beforeEach(async () => {
    ({ store, id: workspace_id } = await open());
  });
  const reserve = (id: string, more: Partial<WorkspaceJob> = {}) => store.reserve(made(id, { workspace_id, ...more }), counted);

  it("never lets someone pass what they may spend, even with several at once, and leaves the others alone", async () => {
    await store.setLimit(workspace_id, "usr_ada", 25);
    const answers = await Promise.all(["a", "b", "c", "d"].map((id) => reserve(id)));
    expect(answers.filter(({ room }) => room)).toHaveLength(2);
    expect(answers.find(({ room }) => !room)).toEqual({ room: false, limit: 25, left: 5 });
    expect(await reserve("e", { user_id: "usr_ben", credits: 500 })).toEqual({ room: true });
    expect(await store.limits(workspace_id)).toEqual({ usr_ada: 25 });
    await store.setLimit(workspace_id, "usr_ada", null);
    expect(await reserve("f")).toEqual({ room: true });
  });

  it("counts the same one once, last month's not at all, and has no room for a stranger", async () => {
    await store.setLimit(workspace_id, "usr_ada", 10);
    await store.add(made("old", { workspace_id, created_at: "2026-12-31T23:59:59.000Z", credits: 90 }));
    expect(await reserve("a")).toEqual({ room: true });
    expect(await reserve("a")).toEqual({ room: true });
    expect(await store.spend(workspace_id, "usr_ada", counted)).toEqual({ limit: 10, spent: 10 });
    expect(await reserve("x", { user_id: "usr_eve" })).toMatchObject({ room: false });
    expect(await store.spend(workspace_id, "usr_eve", counted)).toBeNull();
    await expect(store.setLimit(workspace_id, "usr_eve", 5)).rejects.toThrow("No such member");
  });

  it("counts what was quoted until the engine's figure is final, and then that", async () => {
    await reserve("a");
    await reserve("b", { user_id: "usr_ben", app: "text-to-video" });
    await store.add(made("key", { workspace_id, user_id: null, key_id: "key_1", credits: 0 }));
    expect((await store.due(new Date(NOW + 60_000), 9)).map(({ id }) => id).sort()).toEqual(["a", "b", "key"]);
    await store.change("a", { job_id: "job_a", cost_usd: 0.04, failed_usd: 0, check_at: null });
    await store.change("key", { cost_usd: 0.5, check_at: null });
    expect(await store.byMember(workspace_id, 100)).toMatchObject([{ member_id: null, key_id: "key_1", credits: 50, jobs: 1 }, { member_id: "usr_ben", credits: 10 }, { member_id: "usr_ada", key_id: null, credits: 4, jobs: 1, last_used_at: new Date(NOW).toISOString() }]);
    const { summary, entries } = await store.usageOf(workspace_id, "usr_ada", 100, 9);
    expect(summary).toEqual({ credits: 4, wholesale: { amount: "0.040000", currency: "USD" }, jobs: 1, by_app: [{ app: "text-to-image", credits: 4, jobs: 1 }] });
    expect(entries).toMatchObject([{ id: "a", user_id: workspace_id, member_id: "usr_ada", status: "delivered" }]);
  });

  it("gives back what never started, and leaves out what cost nothing", async () => {
    await reserve("a");
    await reserve("b");
    await store.remove("a");
    await store.change("b", { cost_usd: 0, check_at: null });
    expect(await store.spend(workspace_id, "usr_ada", counted)).toMatchObject({ spent: 0 });
    expect(await store.byMember(workspace_id, 100)).toEqual([]);
  });

  it("forgets who someone was and keeps what the workspace spent", async () => {
    await reserve("a");
    await store.forget("usr_ada");
    expect(await store.byMember(workspace_id, 100)).toMatchObject([{ member_id: null, credits: 10 }]);
  });
});
