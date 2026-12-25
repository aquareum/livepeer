import type { MediaKind, OperatorRole, ReportedResult } from "@livepeer/api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const caller = vi.hoisted(() => ({ session: null as { userId: string } | null, role: null as string | null }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => caller.session }));
vi.mock("@/lib/operator/client", () => ({ operatorRoleOf: async () => caller.role }));
const kept = vi.hoisted(() => ({ results: null as unknown }));
vi.mock("@/lib/moderation", () => ({ resultReports: () => kept.results }));

import { GET } from "../../app/console/reports/results/[id]/file/route";
import { emptyDatabase, testDatabase, useTestDatabase } from "../data/testing";
import { fileReport, reportableResult, waitingReports, wordsOf } from "./filing";
import { moderation } from "./moderation";
import { postgresModerationStore } from "./postgres";
import { resultReports, type ResultPlace } from "./results";
import { postgresResultReportStore } from "./results-postgres";

useTestDatabase();
beforeEach(emptyDatabase);

const picture = { id: "med_1", kind: "image" as const, app: "storyboard/fal-flux-schnell" };
const home = (userId: string, workspaceId: string | null = null) => ({ userId, workspaceId });

function setup() {
  const kinds = new Map<string, MediaKind>();
  const files = new Map([["med_1", "A harbour at dawn"], ["med_2", "A second one"]]);
  const removed: ResultPlace[] = [];
  const storage = { down: false };
  const library = {
    open: async ({ mediaId }: ResultPlace) => (files.has(mediaId) ? { prompt: files.get(mediaId)!, file: { kind: kinds.get(mediaId) ?? "image", address: `https://storage.example/${mediaId}?signed` } } : null),
    remove: async (place: ResultPlace) => {
      if (storage.down) throw new Error("Storage isn't answering");
      removed.push(place);
      files.delete(place.mediaId);
    },
  };
  let minute = 0;
  const desk = resultReports(postgresResultReportStore(testDatabase()), library, (id) => `/console/reports/results/${id}/file`, () => new Date(Date.UTC(2026, 11, 25, 9, minute++)));
  return { desk, files, kinds, removed, storage };
}

describe("reports of results", () => {
  it("answers whoever sent it without the sender or the library's address, and a second one changes the first", async () => {
    const { desk } = setup();
    const first = await desk.report(home("u1"), picture, "sexual", null);
    expect(first).toEqual({ id: first.id, kind: "image", app: picture.app, reason: "sexual", note: null, created_at: expect.any(String), state: "open" });
    expect(await desk.report(home("u1"), picture, "violent", "Blood")).toMatchObject({ id: first.id, reason: "violent", note: "Blood" });
    await desk.report(home("u2", "wsp_1"), picture, "other", null);
    expect(await desk.waiting()).toBe(2);
    expect(JSON.stringify(await desk.list(true))).not.toMatch(/u1|u2|wsp_1|med_1|storage\.example/);
  });

  it("opens a result only while its report is open, and only for a role that decides", async () => {
    const { desk, files } = setup();
    const { id } = await desk.report(home("u1"), picture, "sexual", null);
    const only = async (mayOpen: boolean): Promise<ReportedResult> => (await desk.list(mayOpen))[0]!;
    const closed = { there: false, prompt: null, image: null, video: null, audio: null };
    expect(await only(true)).toMatchObject({ there: true, prompt: "A harbour at dawn", image: `/console/reports/results/${id}/file`, video: null });
    expect(await only(false)).toMatchObject(closed);
    expect(await desk.file(id)).toBe("https://storage.example/med_1?signed");

    await desk.resolve(id, "dismissed");
    expect(await only(true)).toMatchObject({ state: "dismissed", ...closed });
    expect(await desk.file(id)).toBeNull();
    expect(files.has("med_1")).toBe(true);

    // Its owner deletes one that is still open: the report stays, with nothing left to open.
    const second = await desk.report(home("u1"), { ...picture, id: "med_2" }, "spam", null);
    files.delete("med_2");
    expect((await desk.list(true)).find((entry) => entry.id === second.id)).toMatchObject({ state: "open", ...closed });
    expect(await desk.file(second.id)).toBeNull();
  });

  it("says which kind of file it is, so sound is played and a picture shown", async () => {
    const { desk, kinds } = setup();
    for (const kind of ["video", "audio"] as const) {
      kinds.set("med_1", kind);
      const { id } = await desk.report(home("u1"), { ...picture, kind }, "other", null);
      expect((await desk.list(true))[0]).toMatchObject({ kind, image: null, video: null, audio: null, [kind]: `/console/reports/results/${id}/file` });
      await desk.resolve(id, "dismissed");
    }
  });

  it("deletes a result once, closing every open report of it, and a decided report never reaches the library again", async () => {
    const { desk, files, removed } = setup();
    const mine = await desk.report(home("u1", "wsp_1"), picture, "sexual", null);
    await desk.report(home("u2", "wsp_1"), picture, "other", null);
    const kept = await desk.report(home("u1"), { ...picture, id: "med_2" }, "spam", null);
    expect(await desk.resolve(mine.id, "removed")).toMatchObject({ id: mine.id, state: "removed" });
    expect(removed).toEqual([expect.objectContaining({ mediaId: "med_1", workspaceId: "wsp_1", reporter: "u1" })]);
    expect(await desk.waiting()).toBe(1);

    await desk.resolve(kept.id, "dismissed");
    expect(await desk.resolve(kept.id, "removed")).toMatchObject({ state: "dismissed" });
    expect(files.has("med_2")).toBe(true);
    expect(await desk.resolve("rep_nothing", "removed")).toBeNull();
    // Once decided, the same result can be reported again.
    expect((await desk.report(home("u1"), { ...picture, id: "med_2" }, "hateful", null)).id).not.toBe(kept.id);
  });

  it("stays open when storage doesn't answer, so nobody is told it is gone", async () => {
    const { desk, storage } = setup();
    const { id } = await desk.report(home("u1"), picture, "sexual", null);
    storage.down = true;
    await expect(desk.resolve(id, "removed")).rejects.toThrow("Storage isn't answering");
    expect(await desk.waiting()).toBe(1);
  });

  it("keeps a deleted account's reports without saying who sent them", async () => {
    const { desk } = setup();
    await desk.report(home("u1"), picture, "sexual", null);
    await desk.report(home("u2"), picture, "sexual", null);
    await desk.forget("u1");
    await desk.forget("u2");
    expect((await postgresResultReportStore(testDatabase()).all()).map((entry) => entry.reporter)).toEqual([null, null]);
    expect(await desk.waiting()).toBe(2);
  });
});

describe("a reported file", () => {
  const get = (id: string) => GET(new Request("https://instance.example/") as never, { params: Promise.resolve({ id }) });
  it("is served to a role that decides reports while the report is open, and is never cached", async () => {
    const { desk } = setup();
    kept.results = desk;
    const { id } = await desk.report(home("u1"), picture, "sexual", null);
    const as = async (role: OperatorRole | null) => {
      caller.session = { userId: "op" };
      caller.role = role;
      return get(id);
    };
    for (const role of ["owner", "member"] as const) {
      const answer = await as(role);
      expect([answer.status, answer.headers.get("location"), answer.headers.get("cache-control")]).toEqual([302, "https://storage.example/med_1?signed", "no-store"]);
    }
    for (const role of ["viewer", null] as const) expect((await as(role)).status).toBe(404);
    await desk.resolve(id, "dismissed");
    expect((await as("owner")).status).toBe(404);
  });
});

describe("filing a report", () => {
  const surfaces = { app: true, console: true, api: true, mcp: true };
  it("tells the team of a new one, saying how many a phone can show, and nobody when an open one changes", async () => {
    const { desk } = setup();
    const both = { moderation: moderation(postgresModerationStore(testDatabase())), results: desk };
    const reportFiled = vi.fn();
    const file = (note: string) => fileReport(both, { surfaces }, { reportFiled }, () => desk.report(home("u1"), picture, "sexual", note));
    await file("one");
    expect(reportFiled).toHaveBeenCalledExactlyOnceWith({ all: 1, onPhones: 0 });
    await file("two");
    expect(reportFiled).toHaveBeenCalledOnce();

    const mara = { slug: "mara", name: "Mara", author: "studio-north" } as never;
    await fileReport(both, { surfaces }, { reportFiled }, () => both.moderation.report("u1", mara, "spam", null));
    expect(reportFiled).toHaveBeenLastCalledWith({ all: 2, onPhones: 1 });
    // With characters off their reports lead nowhere, and with no Studio none do.
    expect(await waitingReports(both, { surfaces, content: { characters: false } })).toEqual({ all: 1, onPhones: 0 });
    expect(await waitingReports(both, { surfaces: { ...surfaces, app: false } })).toEqual({ all: 0, onPhones: 0 });
  });

  it("takes one of our reasons, and a note cut to its length", () => {
    expect(wordsOf("spam", `  ${"a".repeat(600)}`)).toEqual({ reason: "spam", note: "a".repeat(500) });
    expect(wordsOf("spam", "  ")).toEqual({ reason: "spam", note: null });
    expect(wordsOf("spam", { length: 3 })).toEqual({ reason: "spam", note: null });
    expect(wordsOf("rude", null)).toBeNull();
  });

  it("takes only what was made here, from the library the person is working in", async () => {
    const items = [{ id: "med_1", source: "generation" }, { id: "med_live", source: "recording" }, { id: "med_up", source: "upload" }];
    const client = (current: string) => ({ listMedia: async () => ({ data: items, source: "mock" }), listAccounts: async () => ({ data: { current, accounts: [], invitations: [] }, source: "mock" }) }) as never;
    expect(await reportableResult(client("u1"), "u1", "med_1")).toEqual({ item: items[0], workspaceId: null });
    expect(await reportableResult(client("wsp_1"), "u1", "med_live")).toEqual({ item: items[1], workspaceId: "wsp_1" });
    expect(await reportableResult(client("u1"), "u1", "med_up")).toBeNull();
    expect(await reportableResult(client("u1"), "u1", "med_someone_elses")).toBeNull();
  });
});
