import type { ConversationRecord } from "@livepeer/api-client";
import { schema } from "@livepeer/db";
import { testDatabase } from "@livepeer/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postgresConversationStore } from "./postgres";

const record = (id: string, userId: string, updatedAt: number, workspace: string | null = null): ConversationRecord => ({
  id,
  title: `Chat ${id}`,
  updatedAt,
  owner: { userId, workspace: workspace ? { scope: workspace, by: userId, person: userId } : null },
  messages: [{ id: `${id}_m1`, role: "user", text: "What aspect ratio suits a phone?", cast: null, agent_model: null, created_at: new Date(updatedAt).toISOString() }],
  turns: {},
  asked: null,
});

describe("conversations in Postgres", () => {
  let opened: Awaited<ReturnType<typeof testDatabase>>;
  beforeAll(async () => {
    opened = await testDatabase();
  });
  beforeEach(() => opened.db.delete(schema.conversations));
  afterAll(() => opened.close());

  it("keeps a conversation whole and lists one person's in one account, newest first", async () => {
    const store = postgresConversationStore(opened.db);
    await store.put(record("cnv_old", "usr_adam", 1_000));
    await store.put(record("cnv_new", "usr_adam", 2_000));
    await store.put(record("cnv_team", "usr_adam", 3_000, "wsp_harbour"));
    await store.put(record("cnv_sam", "usr_sam", 4_000));
    expect(await store.get("cnv_old")).toEqual(record("cnv_old", "usr_adam", 1_000));
    expect((await store.list({ userId: "usr_adam", workspaceId: null })).map((entry) => entry.id)).toEqual(["cnv_new", "cnv_old"]);
    expect((await store.list({ userId: "usr_adam", workspaceId: "wsp_harbour" })).map((entry) => entry.id)).toEqual(["cnv_team"]);
    // Their own workspace has their id, and holds the chats from before there were workspaces.
    await store.put(record("cnv_own", "usr_adam", 5_000, "usr_adam"));
    expect((await store.list({ userId: "usr_adam", workspaceId: "usr_adam" })).map((entry) => entry.id)).toEqual(["cnv_own", "cnv_new", "cnv_old"]);
    expect(await store.get("cnv_missing")).toBeNull();
  });

  it("lists the console's chats apart from Studio's, and one that made a video in both", async () => {
    const store = postgresConversationStore(opened.db);
    await store.put(record("cnv_studio", "usr_adam", 1_000));
    await store.put({ ...record("cnv_console", "usr_adam", 2_000), place: "console" });
    await store.put({ ...record("cnv_both", "usr_adam", 3_000), place: "console" });
    await store.update("cnv_both", (latest) => void (latest.place = "both"));
    const listed = async (place?: "studio" | "console") => (await store.list({ userId: "usr_adam", workspaceId: null, ...(place ? { place } : {}) })).map(({ id }) => id);
    expect(await listed()).toEqual(["cnv_both", "cnv_studio"]);
    expect(await listed("console")).toEqual(["cnv_both", "cnv_console"]);
  });

  it("changes one in a single step, and two changes at once both land", async () => {
    const store = postgresConversationStore(opened.db);
    await store.put(record("cnv_a", "usr_adam", 1_000));
    await Promise.all([
      store.update("cnv_a", (latest) => void latest.messages.push({ ...latest.messages[0]!, id: "m2" })),
      store.update("cnv_a", (latest) => void latest.messages.push({ ...latest.messages[0]!, id: "m3" })),
    ]);
    expect((await store.get("cnv_a"))?.messages.map((message) => message.id).sort()).toEqual(["cnv_a_m1", "m2", "m3"]);
    expect(await store.update("cnv_missing", () => {})).toBeNull();
  });

  it("forgets what has been idle since a moment, and deletes one", async () => {
    const store = postgresConversationStore(opened.db);
    await store.put(record("cnv_idle", "usr_adam", 1_000));
    await store.put(record("cnv_fresh", "usr_adam", 5_000));
    expect(await store.forgetIdle(3_000)).toBe(1);
    expect(await store.get("cnv_idle")).toBeNull();
    expect(await store.delete("cnv_fresh")).toBe(true);
    expect(await store.delete("cnv_fresh")).toBe(false);
  });

  it("deletes everyone's in a workspace that goes, and all of one person's, with their account", async () => {
    const store = postgresConversationStore(opened.db);
    await store.put(record("cnv_own", "usr_adam", 1_000));
    await store.put(record("cnv_team", "usr_adam", 2_000, "wsp_harbour"));
    await store.put(record("cnv_gone", "usr_sam", 3_000, "wsp_gone"));
    await store.put(record("cnv_sam", "usr_sam", 4_000, "wsp_harbour"));
    expect(await store.forget("usr_adam", ["wsp_gone"])).toBe(3);
    expect(await store.get("cnv_sam")).not.toBeNull();
  });
});
