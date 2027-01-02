import { memoryGenerations, type GenerationRecord, type GenerationStore } from "@livepeer/api-client";
import { schema } from "@livepeer/db";
import { testDatabase } from "@livepeer/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postgresGenerationStore } from "./postgres";

const at = (minute: number, second = 0): string => new Date(Date.UTC(2026, 10, 30, 12, minute, second)).toISOString();
const made = (id: string, extra: Partial<GenerationRecord> = {}): GenerationRecord => ({
  id,
  user_id: "usr_adam",
  workspace_id: null,
  app: "text-to-image",
  job_id: null,
  submission: { app: "text-to-image", path: "/v1/images/generations", method: "POST", mode: "async", payload: { prompt: "A lighthouse" }, timeout_s: 120, max_attempts: 2, operation_ref: id },
  profile: "openai.images.v1",
  request: { kind: "image", app: "text-to-image", prompt: "A lighthouse", aspect: "1:1", duration_seconds: null, resolution: null },
  inputs: [],
  handed: null,
  state: "queued",
  failure_code: null,
  paid: false,
  media_id: null,
  result_expires_at: null,
  checked_at: null,
  collecting_until: null,
  created_at: at(0),
  started_at: null,
  ended_at: null,
  settle_at: null,
  given_back_at: null,
  notice_at: null,
  notice_failures: 0,
  held_at: null,
  sent_at: null,
  api_key_id: null,
  ...extra,
});
const mine = { userId: "usr_adam", workspaceId: null };

const implementations: Array<[string, () => Promise<{ fresh: () => Promise<GenerationStore>; close: () => Promise<void> }>]> = [
  [
    "Postgres",
    async () => {
      const { db, close } = await testDatabase();
      return {
        fresh: async () => {
          await db.delete(schema.generations);
          return postgresGenerationStore(db);
        },
        close,
      };
    },
  ],
  ["memory", async () => ({ fresh: async () => memoryGenerations(), close: async () => undefined })],
];

describe.each(implementations)("generations over %s", (_kind, open) => {
  let opened: Awaited<ReturnType<(typeof implementations)[number][1]>>;
  let store: GenerationStore;
  beforeAll(async () => {
    opened = await open();
  });
  beforeEach(async () => {
    store = await opened.fresh();
  });
  afterAll(() => opened.close());

  it("keeps one as it was given", async () => {
    const entry = made("gen_1", { workspace_id: "wsp_north", state: "running", job_id: "job", started_at: at(1), checked_at: at(2), result_expires_at: at(50) });
    expect(await store.insert(entry, 4)).toBe("placed");
    expect(await store.get("gen_1")).toEqual(entry);
    expect(await store.get("gen_none")).toBeNull();
  });

  it("lists an account's own, newest first, and only the open ones when asked", async () => {
    await store.insert(made("gen_old", { state: "succeeded", created_at: at(0) }), 4);
    await store.insert(made("gen_new", { created_at: at(5) }), 4);
    await store.insert(made("gen_rae", { user_id: "usr_rae" }), 4);
    await store.insert(made("gen_team", { workspace_id: "wsp_north" }), 4);
    expect((await store.list(mine, { limit: 10 })).map((row) => row.id)).toEqual(["gen_new", "gen_old"]);
    expect((await store.list(mine, { limit: 1 })).map((row) => row.id)).toEqual(["gen_new"]);
    expect((await store.list(mine, { open: true, limit: 10 })).map((row) => row.id)).toEqual(["gen_new"]);
    expect((await store.list({ userId: "usr_adam", workspaceId: "wsp_north" }, { limit: 10 })).map((row) => row.id)).toEqual(["gen_team"]);
    // What someone asked for in a workspace is theirs to follow, and not the others'.
    expect(await store.list({ userId: "usr_rae", workspaceId: "wsp_north" }, { limit: 10 })).toEqual([]);
  });

  it("keeps what someone made before there were workspaces in their own, which has their id", async () => {
    await store.insert(made("gen_before"), 4);
    await store.insert(made("gen_since", { workspace_id: "usr_adam", created_at: at(5) }), 4);
    expect((await store.list({ userId: "usr_adam", workspaceId: "usr_adam" }, { limit: 10 })).map((row) => row.id)).toEqual(["gen_since", "gen_before"]);
    expect(await store.forget("usr_adam")).toBe(2);
  });

  it("counts what is open for each person in a workspace, and passes over those one balance can't pay for", async () => {
    await store.insert(made("gen_ada", { workspace_id: "wsp_north", held_at: at(1) }), 1);
    expect(await store.insert(made("gen_rae", { workspace_id: "wsp_north", user_id: "usr_rae", held_at: at(2) }), 1)).toBe("placed");
    await store.insert(made("gen_own", { held_at: at(3) }), 1);
    expect((await store.takeFromLine(new Date(at(9)), { exceptPayers: ["wsp_north"] }))?.id).toBe("gen_own");
  });

  it("never passes the limit, even when several are asked for at once", async () => {
    const taken = await Promise.all(Array.from({ length: 7 }, (_, index) => store.insert(made(`gen_${index}`), 4)));
    expect(taken.filter((placed) => placed === "placed")).toHaveLength(4);
    expect(taken.filter((placed) => placed === "full")).toHaveLength(3);
    expect(await store.insert(made("gen_rae", { user_id: "usr_rae" }), 4)).toBe("placed");
    const [first] = await store.list(mine, { open: true, limit: 1 });
    await store.change(first?.id ?? "", { state: "failed", failure_code: "cancelled", ended_at: at(1) });
    expect(await store.insert(made("gen_after"), 4)).toBe("placed");
  });

  it("adds one id once, even when it is asked for several times at once", async () => {
    const asked = await Promise.all(Array.from({ length: 5 }, () => store.insert(made("gen_same"), 4)));
    expect(asked.filter((placed) => placed === "placed")).toHaveLength(1);
    expect(asked.filter((placed) => placed === "taken")).toHaveLength(4);
    // Said even with no room left, since nothing would be added.
    expect(await store.insert(made("gen_same"), 1)).toBe("taken");
  });

  it("discards one the engine has no job for, and never one it has", async () => {
    await store.insert(made("gen_none"), 4);
    await store.insert(made("gen_job", { job_id: "job" }), 4);
    expect(await store.discard("gen_none")).toBe(true);
    expect(await store.get("gen_none")).toBeNull();
    expect(await store.discard("gen_job")).toBe(false);
    expect(await store.get("gen_job")).not.toBeNull();
    expect(await store.discard("gen_none")).toBe(false);
  });

  it("leaves one that has ended alone", async () => {
    await store.insert(made("gen_1"), 4);
    expect(await store.change("gen_1", { state: "running", job_id: "job", started_at: at(1) })).toMatchObject({ state: "running", job_id: "job" });
    expect(await store.change("gen_1", { state: "succeeded", media_id: "med_1", ended_at: at(2) })).toMatchObject({ state: "succeeded", media_id: "med_1" });
    expect(await store.change("gen_1", { state: "running" })).toMatchObject({ state: "succeeded", media_id: "med_1" });
    expect(await store.change("gen_none", { state: "running" })).toBeNull();
  });

  it("gives the result to one caller at a time, and to another once the first's time is up", async () => {
    await store.insert(made("gen_1", { state: "running" }), 4);
    const now = new Date(at(1));
    const taken = await Promise.all([1, 2, 3].map(() => store.claim("gen_1", now, new Date(at(2)))));
    expect(taken.filter(Boolean)).toHaveLength(1);
    expect(await store.claim("gen_1", new Date(at(3)), new Date(at(4)))).toBe(true);
    await store.change("gen_1", { state: "succeeded", ended_at: at(3) });
    expect(await store.claim("gen_1", new Date(at(9)), new Date(at(10)))).toBe(false);
  });

  it("knows how long an app's jobs usually take", async () => {
    expect(await store.typicalMs("text-to-image")).toBeNull();
    for (const [index, seconds] of [4, 30, 6].entries()) await store.insert(made(`gen_${index}`, { state: "succeeded", started_at: at(1), ended_at: at(1, seconds) }), 9);
    await store.insert(made("gen_failed", { state: "failed", started_at: at(1), ended_at: at(1, 50) }), 9);
    expect(await store.typicalMs("text-to-image")).toBe(6000);
  });

  it("finds open ones nobody has asked about lately, the longest unasked first", async () => {
    await store.insert(made("gen_late", { checked_at: at(5) }), 9);
    await store.insert(made("gen_new", { checked_at: at(20) }), 9);
    await store.insert(made("gen_never"), 9);
    await store.insert(made("gen_done", { state: "succeeded", checked_at: at(1) }), 9);
    expect((await store.unattended(new Date(at(10)), 9)).map((row) => row.id)).toEqual(["gen_never", "gen_late"]);
    expect(await store.unattended(new Date(at(10)), 1)).toHaveLength(1);
  });

  it("finds only some accounts' own open ones when they are named", async () => {
    await store.insert(made("gen_mine"), 9);
    await store.insert(made("gen_rae", { user_id: "usr_rae" }), 9);
    await store.insert(made("gen_team", { workspace_id: "wsp_north" }), 9);
    expect((await store.unattended(new Date(at(10)), 9, ["usr_adam"])).map((row) => row.id)).toEqual(["gen_mine"]);
    expect(await store.unattended(new Date(at(10)), 9, [])).toEqual([]);
  });

  it("hands out what an app is to be told once it has ended, each to one caller at a time", async () => {
    const due = { now: new Date(at(10)), until: new Date(at(11)), endedSince: new Date(at(2)), limit: 9 };
    await store.insert(made("gen_1", { notice_at: at(0) }), 9);
    await store.insert(made("gen_2", { notice_at: at(0) }), 9);
    await store.insert(made("gen_open", { notice_at: at(0) }), 9);
    await store.insert(made("gen_untold"), 9);
    await store.insert(made("gen_stale", { notice_at: at(0) }), 9);
    await store.insert(made("gen_rae", { user_id: "usr_rae", notice_at: at(0) }), 9);
    for (const id of ["gen_1", "gen_2", "gen_untold", "gen_rae"]) await store.change(id, { state: "succeeded", ended_at: at(5) });
    await store.change("gen_stale", { state: "failed", ended_at: at(1) });
    const taken = (await Promise.all([1, 2, 3].map(() => store.takeNotices("usr_adam", due)))).flat();
    expect(taken.map((row) => row.id).sort()).toEqual(["gen_1", "gen_2"]);
    // One told is done with, and one that failed waits for its next try.
    await store.noticed("gen_1", { notice_at: null, notice_failures: 0 });
    await store.noticed("gen_2", { notice_at: at(20), notice_failures: 1 });
    expect(await store.takeNotices("usr_adam", { ...due, now: new Date(at(15)) })).toEqual([]);
    expect(await store.takeNotices("usr_adam", { ...due, now: new Date(at(21)), until: new Date(at(22)) })).toMatchObject([{ id: "gen_2", notice_failures: 1 }]);
  });

  it("keeps when a failure's cost is due a look, and what was given back", async () => {
    await store.insert(made("gen_due"), 9);
    await store.insert(made("gen_sooner"), 9);
    await store.change("gen_due", { state: "failed", paid: true, ended_at: at(1), settle_at: at(3) });
    await store.change("gen_sooner", { state: "failed", paid: true, ended_at: at(1), settle_at: at(2) });
    expect(await store.toSettle(new Date(at(1)), 9)).toEqual([]);
    expect((await store.toSettle(new Date(at(3)), 9)).map((row) => row.id)).toEqual(["gen_sooner", "gen_due"]);
    // Recorded after it has ended, which nothing else is.
    await store.settle("gen_due", { settle_at: null, given_back_at: at(4) });
    await store.settle("gen_sooner", { settle_at: at(9) });
    expect(await store.get("gen_due")).toMatchObject({ settle_at: null, given_back_at: at(4) });
    expect(await store.get("gen_sooner")).toMatchObject({ settle_at: at(9), given_back_at: null });
    expect(await store.givenBackSince("usr_adam", new Date(at(4)))).toBe(1);
    expect(await store.givenBackSince("usr_adam", new Date(at(5)))).toBe(0);
    expect(await store.givenBackSince("usr_rae", new Date(at(0)))).toBe(0);
  });

  it("forgets old failures, and nothing that succeeded, is open or is still to be looked at", async () => {
    await store.insert(made("gen_old", { state: "failed", ended_at: at(1) }), 9);
    await store.insert(made("gen_new", { state: "failed", ended_at: at(9) }), 9);
    await store.insert(made("gen_due", { state: "failed", ended_at: at(1), settle_at: at(2) }), 9);
    await store.insert(made("gen_kept", { state: "succeeded", ended_at: at(1) }), 9);
    await store.insert(made("gen_open"), 9);
    expect(await store.forgetFailed(new Date(at(5)))).toBe(1);
    expect(await store.get("gen_old")).toBeNull();
    expect(await store.list(mine, { limit: 9 })).toHaveLength(4);
  });

  it("removes the one behind a library item that was deleted", async () => {
    await store.insert(made("gen_1", { state: "succeeded", media_id: "med_1" }), 4);
    await store.insert(made("gen_2", { state: "succeeded", media_id: "med_2" }), 4);
    await store.deleteMade("med_1");
    expect((await store.list(mine, { limit: 9 })).map((row) => row.id)).toEqual(["gen_2"]);
  });

  it("forgets a person's own, what they didn't share elsewhere, and workspaces that went with them", async () => {
    await store.insert(made("gen_1"), 4);
    await store.insert(made("gen_own", { workspace_id: "usr_adam" }), 4);
    await store.insert(made("gen_shared", { workspace_id: "wsp_north", state: "succeeded", media_id: "med_shared" }), 4);
    await store.insert(made("gen_kept", { workspace_id: "wsp_north", state: "succeeded", media_id: "med_kept" }), 4);
    await store.insert(made("gen_theirs", { workspace_id: "wsp_north", user_id: "usr_ana" }), 4);
    await store.insert(made("gen_gone", { workspace_id: "wsp_gone", user_id: "usr_ana" }), 4);
    expect(await store.forget("usr_adam", ["wsp_gone"], ["med_shared"])).toBe(4);
    for (const id of ["gen_1", "gen_own", "gen_kept", "gen_gone"]) expect(await store.get(id)).toBeNull();
    for (const id of ["gen_shared", "gen_theirs"]) expect(await store.get(id)).not.toBeNull();
  });

  it("tells the operator what became of a job, and nothing of what was asked for or whose it is", async () => {
    await store.insert(made("gen_1", { job_id: "job_1", state: "failed", failure_code: "failed", paid: true, media_id: "med_1", ended_at: at(3), given_back_at: at(5) }), 4);
    await store.insert(made("gen_2", { job_id: "job_2", state: "running" }), 4);
    expect(await store.outcomeOf("job_1")).toEqual({ job_id: "job_1", state: "failed", failure_code: "failed", ended_at: at(3), settle_at: null, given_back_at: at(5) });
    expect(await store.outcomeOf("job_2")).toEqual({ job_id: "job_2", state: "running", failure_code: null, ended_at: null, settle_at: null, given_back_at: null });
    expect(await store.outcomeOf("job_none")).toBeNull();
  });

  it("counts what is finished and not yet copied, with the first to be dropped, and what was lost lately", async () => {
    expect(await store.tally(new Date(at(0)))).toEqual({ to_collect: 0, collect_by: null, lost: 0 });
    await store.insert(made("gen_waiting"), 9);
    await store.insert(made("gen_soon", { state: "running", result_expires_at: at(40) }), 9);
    await store.insert(made("gen_later", { user_id: "usr_rae", state: "running", result_expires_at: at(50) }), 9);
    await store.insert(made("gen_kept", { state: "succeeded", result_expires_at: at(30), ended_at: at(2) }), 9);
    await store.insert(made("gen_lost", { state: "failed", failure_code: "result_lost", result_expires_at: at(1), ended_at: at(6) }), 9);
    await store.insert(made("gen_lost_long_ago", { state: "failed", failure_code: "result_lost", ended_at: at(1) }), 9);
    await store.insert(made("gen_failed", { state: "failed", failure_code: "failed", ended_at: at(6) }), 9);
    expect(await store.tally(new Date(at(5)))).toEqual({ to_collect: 2, collect_by: at(40), lost: 1 });
    await store.insert(made("gen_never_ended", { state: "running", created_at: at(-600) }), 9);
    expect(await store.underWay(new Date(at(-120)))).toBe(3);
  });

  it("holds a line across accounts, in the order it was asked for, and gives each to one caller", async () => {
    const session = { app: "ray", operation_ref: "", max_duration_s: 900, idle_timeout_s: 60, keepalive_path: "/status" };
    expect(await store.hasLine()).toBe(false);
    expect(await store.takeFromLine(new Date(at(9)))).toBeNull();
    await store.insert(made("gen_2", { created_at: at(2), held_at: at(2), submission: session }), 9);
    await store.insert(made("gen_1", { created_at: at(1), held_at: at(1), submission: session }), 9);
    await store.insert(made("gen_3", { user_id: "usr_rae", created_at: at(3), held_at: at(3) }), 9);
    await store.insert(made("gen_sent", { created_at: at(4), submission: session }), 9);
    expect(await store.hasLine()).toBe(true);
    // Nobody follows or counts what the engine has never heard of.
    expect((await store.unattended(new Date(at(50)), 9)).map(({ id }) => id)).toEqual(["gen_sent"]);
    expect([await store.underWay(new Date(at(0))), await store.underWay(new Date(at(0)), "sessions")]).toEqual([1, 1]);

    const both = await Promise.all([store.takeFromLine(new Date(at(30))), store.takeFromLine(new Date(at(30)), { exceptPayers: ["usr_adam"] })]);
    expect(both).toMatchObject([{ id: "gen_1", held_at: null, sent_at: at(30), checked_at: at(30) }, { id: "gen_3" }]);
    expect(await store.takeFromLine(new Date(at(30)), { id: "gen_1" })).toBeNull();
    // Counted from when it was sent, however long it waited.
    expect([await store.underWay(new Date(at(29))), await store.underWay(new Date(at(29)), "sessions")]).toEqual([2, 1]);

    // A session is looked for once it has a job, until it has run out, and only while nobody asks about it.
    const unasked = async (now: number, since: number) => (await store.unaskedSessions(new Date(at(now)), new Date(at(since)), 9)).map(({ id }) => id);
    expect(await unasked(10, 9)).toEqual([]);
    await store.change("gen_sent", { job_id: "job_sent" });
    expect([await unasked(10, 9), await unasked(10, 4), await unasked(20, 19)]).toEqual([["gen_sent"], [], []]);
    await store.change("gen_sent", { checked_at: at(9) });
    expect([await unasked(11, 9), await unasked(11, 10)]).toEqual([[], ["gen_sent"]]);
    expect([await store.claim("gen_1", new Date(at(30)), new Date(at(120))), await store.claim("gen_1", new Date(at(31)), new Date(at(121)))]).toEqual([true, false]);
    await store.letGoOfAll();
    expect(await store.claim("gen_1", new Date(at(32)), new Date(at(122)))).toBe(true);

    await store.putBackInLine("gen_1");
    expect(await store.takeFromLine(new Date(at(31)))).toMatchObject({ id: "gen_1" });
    await store.change("gen_1", { job_id: "job_1" });
    await store.putBackInLine("gen_1");
    expect(await store.takeFromLine(new Date(at(32)), { id: "gen_2" })).toMatchObject({ id: "gen_2" });
    expect(await store.hasLine()).toBe(false);
  });
});
