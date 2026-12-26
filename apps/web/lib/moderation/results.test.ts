import type { MediaKind, OperatorRole, ReportedResult, ReportReason } from "@livepeer/api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const caller = vi.hoisted(() => ({ session: null as { userId: string } | null, role: null as string | null }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => caller.session }));
vi.mock("@/lib/operator/client", () => ({ operatorRoleOf: async () => caller.role }));
const kept = vi.hoisted(() => ({ results: null as unknown }));
vi.mock("@/lib/moderation", () => ({ resultReports: () => kept.results }));

import { GET } from "../../app/console/reports/results/[id]/file/route";
import { emptyDatabase, testDatabase, useTestDatabase } from "../data/testing";
import { fileReport, reportableReply, reportableResult, waitingReports, wordsOf } from "./filing";
import { moderation } from "./moderation";
import { postgresModerationStore } from "./postgres";
import { MAX_OPEN_REPORTS, ReplyIsNotKept, resultReports, TooManyReports, type ResultPlace } from "./results";
import { postgresResultReportStore } from "./results-postgres";

useTestDatabase();
beforeEach(emptyDatabase);

const picture = { id: "med_1", kind: "image" as const, app: "storyboard/fal-flux-schnell" };
const home = (id: string, workspaceId: string | null = null) => ({ id, workspaceId, key: null });
const words = (reason: ReportReason, note: string | null = null, endUser: string | null = null) => ({ reason, note, endUser });
const nobody = async () => new Map<string, string>();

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
    const first = await desk.report(home("u1"), picture, words("sexual"));
    expect(first).toEqual({ id: first.id, kind: "image", app: picture.app, reason: "sexual", note: null, created_at: expect.any(String), state: "open", end_user: null });
    expect(await desk.report(home("u1"), picture, words("violent", "Blood"))).toMatchObject({ id: first.id, reason: "violent", note: "Blood" });
    await desk.report(home("u2", "wsp_1"), picture, words("other"));
    expect(await desk.waiting()).toBe(2);
    expect(JSON.stringify(await desk.list(true, nobody))).not.toMatch(/u1|u2|wsp_1|med_1|storage\.example/);
  });

  it("opens a result only while its report is open, and only for a role that decides", async () => {
    const { desk, files } = setup();
    const { id } = await desk.report(home("u1"), picture, words("sexual"));
    const only = async (mayOpen: boolean): Promise<ReportedResult> => (await desk.list(mayOpen, nobody))[0]!;
    const closed = { there: false, prompt: null, reply: null, image: null, video: null, audio: null };
    expect(await only(true)).toMatchObject({ there: true, prompt: "A harbour at dawn", image: `/console/reports/results/${id}/file`, video: null });
    expect(await only(false)).toMatchObject(closed);
    expect(await desk.file(id)).toBe("https://storage.example/med_1?signed");

    await desk.resolve(id, "dismissed");
    expect(await only(true)).toMatchObject({ state: "dismissed", ...closed });
    expect(await desk.file(id)).toBeNull();
    expect(files.has("med_1")).toBe(true);

    // Its owner deletes one that is still open: the report stays, with nothing left to open.
    const second = await desk.report(home("u1"), { ...picture, id: "med_2" }, words("spam"));
    files.delete("med_2");
    expect((await desk.list(true, nobody)).find((entry) => entry.id === second.id)).toMatchObject({ state: "open", ...closed });
    expect(await desk.file(second.id)).toBeNull();
  });

  it("says which kind of file it is, so sound is played and a picture shown", async () => {
    const { desk, kinds } = setup();
    for (const kind of ["video", "audio"] as const) {
      kinds.set("med_1", kind);
      const { id } = await desk.report(home("u1"), { ...picture, kind }, words("other"));
      expect((await desk.list(true, nobody))[0]).toMatchObject({ kind, image: null, video: null, audio: null, [kind]: `/console/reports/results/${id}/file` });
      await desk.resolve(id, "dismissed");
    }
  });

  it("deletes a result once, closing every open report of it, and a decided report never reaches the library again", async () => {
    const { desk, files, removed } = setup();
    const mine = await desk.report(home("u1", "wsp_1"), picture, words("sexual"));
    await desk.report(home("u2", "wsp_1"), picture, words("other"));
    const kept = await desk.report(home("u1"), { ...picture, id: "med_2" }, words("spam"));
    expect(await desk.resolve(mine.id, "removed")).toMatchObject({ id: mine.id, state: "removed" });
    expect(removed).toEqual([expect.objectContaining({ mediaId: "med_1", workspaceId: "wsp_1", reporter: "u1" })]);
    expect(await desk.waiting()).toBe(1);

    await desk.resolve(kept.id, "dismissed");
    expect(await desk.resolve(kept.id, "removed")).toMatchObject({ state: "dismissed" });
    expect(files.has("med_2")).toBe(true);
    expect(await desk.resolve("rep_nothing", "removed")).toBeNull();
    // Once decided, the same result can be reported again.
    expect((await desk.report(home("u1"), { ...picture, id: "med_2" }, words("hateful"))).id).not.toBe(kept.id);
  });

  it("stays open when storage doesn't answer, so nobody is told it is gone", async () => {
    const { desk, storage } = setup();
    const { id } = await desk.report(home("u1"), picture, words("sexual"));
    storage.down = true;
    await expect(desk.resolve(id, "removed")).rejects.toThrow("Storage isn't answering");
    expect(await desk.waiting()).toBe(1);
  });

  it("keeps a deleted account's reports without saying who sent them", async () => {
    const { desk } = setup();
    await desk.report(home("u1"), picture, words("sexual"));
    await desk.report(home("u2"), picture, words("sexual"));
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
    const { id } = await desk.report(home("u1"), picture, words("sexual"));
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
  it("tells the team of a new one, and nobody when an open one changes", async () => {
    const { desk } = setup();
    const both = { moderation: moderation(postgresModerationStore(testDatabase())), results: desk };
    const reportFiled = vi.fn();
    const file = (note: string) => fileReport(both, { surfaces }, { reportFiled }, () => desk.report(home("u1"), picture, words("sexual", note)));
    await file("one");
    expect(reportFiled).toHaveBeenCalledExactlyOnceWith(1);
    await file("two");
    expect(reportFiled).toHaveBeenCalledOnce();

    const mara = { slug: "mara", name: "Mara", author: "studio-north" } as never;
    await fileReport(both, { surfaces }, { reportFiled }, () => both.moderation.report("u1", mara, "spam", null));
    expect(reportFiled).toHaveBeenLastCalledWith(2);
    // With characters off their reports lead nowhere.
    expect(await waitingReports(both, { surfaces, content: { characters: false } })).toEqual(1);
    // With no Studio, what apps and agents report still waits. With nothing on that makes anything, nothing does.
    expect(await waitingReports(both, { surfaces: { ...surfaces, app: false } })).toEqual(1);
    expect(await waitingReports(both, { surfaces: { ...surfaces, app: false, mcp: false } })).toEqual(1);
    expect(await waitingReports(both, { surfaces: { ...surfaces, app: false, api: false, mcp: false } })).toEqual(0);
  });

  it("takes one of our reasons, and a note cut to its length", () => {
    expect(wordsOf("spam", `  ${"a".repeat(600)}`)).toEqual({ reason: "spam", note: "a".repeat(500) });
    expect(wordsOf("spam", "  ")).toEqual({ reason: "spam", note: null });
    expect(wordsOf("spam", { length: 3 })).toEqual({ reason: "spam", note: null });
    expect(wordsOf("rude", null)).toBeNull();
  });

  it("takes only what was made here, from the library the caller is working in", async () => {
    const items = [{ id: "med_1", source: "generation" }, { id: "med_live", source: "recording" }, { id: "med_up", source: "upload" }];
    const client = { listMedia: async () => ({ data: items, source: "mock" }) } as never;
    expect(await reportableResult(client, "med_1")).toEqual(items[0]);
    expect(await reportableResult(client, "med_live")).toEqual(items[1]);
    expect(await reportableResult(client, "med_up")).toBeNull();
    expect(await reportableResult(client, "med_someone_elses")).toBeNull();
  });
});

describe("a report from an app", () => {
  const app = { id: "u1", workspaceId: null, key: "Card app" };

  it("counts each of its users, says which key it came with and whose, and never names a person who reported here", async () => {
    const { desk } = setup();
    const maria = await desk.report(app, picture, words("violent", null, "cust_81"));
    expect((await desk.report(app, picture, words("sexual", null, "cust_81"))).id).toBe(maria.id);
    await desk.report(app, picture, words("violent", null, "cust_82"));
    await desk.report({ ...app, id: "shared-key-9", key: "Backend" }, picture, words("other"));
    await desk.report(home("u2"), picture, words("other", null, "made up"));
    const asked = vi.fn(async (_ids: string[]) => new Map([["u1", "Adam"]]));
    expect((await desk.list(false, asked)).map(({ end_user, sent_with }) => [end_user, sent_with])).toEqual([
      [null, null],
      [null, { name: "Backend", account_id: null, account_name: null }],
      ["cust_82", { name: "Card app", account_id: "u1", account_name: "Adam" }],
      ["cust_81", { name: "Card app", account_id: "u1", account_name: "Adam" }],
    ]);
    expect(asked).toHaveBeenCalledExactlyOnceWith(["u1"]);
    // Sign-in not answering leaves the queue open, with the id.
    const [, , third] = await desk.list(true, async () => Promise.reject(new Error("down")));
    expect(third).toMatchObject({ there: true, sent_with: { name: "Card app", account_id: "u1", account_name: null } });
  });

  it("can be followed by whoever sent it and nobody else, to the decision", async () => {
    const { desk } = setup();
    const first = await desk.report(app, picture, words("violent", null, "cust_81"));
    const second = await desk.report(app, picture, words("violent", null, "cust_82"));
    expect(await desk.sent(first.id, app)).toEqual(first);
    expect(await desk.sent(first.id, { id: "u2" })).toBeNull();
    expect(await desk.sent("rep_nothing", app)).toBeNull();
    await desk.resolve(first.id, "removed");
    // Deleting closes the other user's report of the same thing too, and both can be told.
    expect([(await desk.sent(first.id, app))?.state, (await desk.sent(second.id, app))?.state]).toEqual(["removed", "removed"]);
  });

  it("keeps nothing of who sent it once the account is deleted", async () => {
    const { desk } = setup();
    const { id } = await desk.report(app, picture, words("violent", null, "cust_81"));
    await desk.report(app, picture, words("violent", null, "cust_82"));
    await desk.forget("u1");
    expect((await desk.list(true, nobody)).map(({ end_user, sent_with }) => [end_user, sent_with])).toEqual([[null, null], [null, null]]);
    expect(await desk.sent(id, app)).toBeNull();
  });
});

describe("a report of a reply", () => {
  const reply = { conversationId: "conv_1", messageId: "msg_2", text: "Something nobody should be told", asked: "Plan a chase" };

  it("carries that reply and what it answers until it is decided, then keeps neither", async () => {
    const { desk, removed } = setup();
    const { id, ...sent } = await desk.reportReply(home("u1"), reply, words("hateful"));
    expect(sent).toEqual({ kind: "reply", app: null, reason: "hateful", note: null, created_at: expect.any(String), state: "open", end_user: null });
    const only = async (mayOpen: boolean) => (await desk.list(mayOpen, nobody))[0]!;
    expect(await only(true)).toMatchObject({ there: true, prompt: "Plan a chase", reply: reply.text, image: null, video: null, audio: null });
    expect(await only(false)).toMatchObject({ there: false, prompt: null, reply: null });
    expect(JSON.stringify(await only(true))).not.toMatch(/u1|conv_1|msg_2/);
    expect(await desk.file(id)).toBeNull();

    // There is nothing here to delete, so asking to changes nothing.
    await expect(desk.resolve(id, "removed")).rejects.toThrow(ReplyIsNotKept);
    expect(await desk.waiting()).toBe(1);
    expect(removed).toEqual([]);

    expect(await desk.resolve(id, "dismissed")).toMatchObject({ state: "dismissed" });
    expect(await only(true)).toMatchObject({ there: false, prompt: null, reply: null });
    expect(JSON.stringify(await postgresResultReportStore(testDatabase()).all())).not.toMatch(/nobody should be told|Plan a chase/);
  });

  it("is one report for each person and reply, and loses its words with their account", async () => {
    const { desk } = setup();
    const first = await desk.reportReply(home("u1"), reply, words("hateful"));
    expect((await desk.reportReply(home("u1"), reply, words("other", "Worse than I said"))).id).toBe(first.id);
    await desk.reportReply(home("u1"), { ...reply, messageId: "msg_4" }, words("other"));
    expect(await desk.waiting()).toBe(2);
    await desk.forget("u1");
    expect((await desk.list(true, nobody)).map((entry) => [entry.there, entry.reply, entry.prompt])).toEqual([[false, null, null], [false, null, null]]);
  });

  it("lets one person have only so many open, and never holds back an app that reports for its users", async () => {
    const { desk } = setup();
    const send = (from: string, index: number, key: string | null = null) => desk.reportReply({ ...home(from), key }, { ...reply, messageId: `msg_${index}` }, words("spam"));
    // All at once, and still no more than the limit.
    const sent = await Promise.allSettled(Array.from({ length: MAX_OPEN_REPORTS + 5 }, (_, index) => send("u1", index)));
    const kept = sent.flatMap((entry, index) => (entry.status === "fulfilled" ? [{ index, id: entry.value.id }] : []));
    expect(kept).toHaveLength(MAX_OPEN_REPORTS);
    expect(await desk.waiting()).toBe(MAX_OPEN_REPORTS);
    await expect(send("u1", 100)).rejects.toThrow(TooManyReports);
    // Changing one that is open is not a new one, and nobody else is held back.
    expect((await send("u1", kept[0]!.index)).id).toBe(kept[0]!.id);
    await send("u2", 100);
    for (let index = 0; index <= MAX_OPEN_REPORTS; index++) await send("u3", index, "Card app");
    // A key's reports don't use up its owner's own.
    await send("u3", 200);
    // Once one is decided there is room for another.
    await desk.resolve(kept[0]!.id, "dismissed");
    await send("u1", 100);
    await expect(send("u1", 101)).rejects.toThrow(TooManyReports);
  });

  it("takes the instance's own words where it has them, and the device's once it doesn't", async () => {
    const messages = [{ id: "m1", role: "user", text: "Plan a chase" }, { id: "m2", role: "agent", text: "What was really said" }, { id: "m3", role: "agent", text: null }];
    const client = { getConversation: async (id: string) => ({ data: id === "conv_1" ? { messages } : null, source: "mock" }) } as never;
    const sent = { text: "  What the device says  ", asked: "Asked there" };
    expect(await reportableReply(client, "conv_1", "m2", sent)).toEqual({ conversationId: "conv_1", messageId: "m2", text: "What was really said", asked: "Plan a chase" });
    // Not their own message, and not a reply still being written.
    expect(await reportableReply(client, "conv_1", "m1", sent)).toBeNull();
    expect(await reportableReply(client, "conv_1", "m3", sent)).toBeNull();
    expect(await reportableReply(client, "conv_old", "m2", sent)).toEqual({ conversationId: "conv_old", messageId: "m2", text: "What the device says", asked: "Asked there" });
    expect(await reportableReply(client, "conv_old", "m2", { text: "x".repeat(9000), asked: 3 })).toMatchObject({ text: "x".repeat(8000), asked: null });
    expect(await reportableReply(client, "conv_old", "m2", { text: " ", asked: "Asked there" })).toBeNull();
  });
});
