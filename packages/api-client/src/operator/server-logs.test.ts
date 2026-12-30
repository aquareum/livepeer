import { describe, expect, it, vi } from "vitest";

import { cleaned, createMockProvider, createOperatorClient, mockServerLogs, troublesIn, type ServerLog, type ServerProgram } from "../index";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 29, 12, minute)).toISOString();
const log = (program: ServerProgram, ...texts: Array<string | { text: string; error: boolean }>): ServerLog => ({
  program,
  state: "read",
  started_at: at(0),
  lines: texts.map((each, index) => ({ at: at(index), ...(typeof each === "string" ? { text: each } : each) })),
});
/** As the engine writes a line at its pin (`livepeer_builder/logging.py`). */
const engine = (level: string, event: string, message: string, more = {}) => JSON.stringify({ ts: at(0), level, logger: "livepeer_builder.x", message, event, ...more });

describe("a line of a log, before anyone sees it", () => {
  it.each([
    ["refused lpk_live_9aB3kd83JdkslQ for sam@example.com", ["lpk_live", "sam@"]],
    ["GET https://arb-mainnet.g.alchemy.com/v2/abcDEF123456 failed", ["abcDEF", "/v2/"]],
    ["postgres://livepeer:hunter2@db:5432/livepeer refused", ["hunter2", "livepeer:"]],
    ["postgres://livepeer:hun@ter2@db:5432/x refused", ["hun", "ter2"]],
    ["Authorization: Bearer abc.def-123 was refused", ["abc.def"]],
    ['{"password": "a b c", "user": "x"}', ["a b c"]],
    ["SESSION_SECRET=correcthorse is short", ["correcthorse"]],
    ["api_key: 'one two' and token=xyz", ["one two", "xyz"]],
    ["jwt eyJhbGciOi.eyJzdWIiOi.c2lnbmF0", ["eyJ", "c2lnb"]],
    [`key 0x${"ab12".repeat(16)}`, ["ab12ab12"]],
    ['couldn’t make it, prompt: "a cat, in a hat"', ["cat", "hat"]],
    ["wrong key whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", ["MfKQ"]],
  ])("%s", (line, secrets) => {
    for (const secret of secrets) expect(cleaned(line)).not.toContain(secret);
  });

  it("keeps what says what happened, on one line and not too long", () => {
    expect(cleaned("connect ECONNREFUSED 10.0.0.4:8081\n    at net.js")).toBe("connect ECONNREFUSED 10.0.0.4:8081 at net.js");
    expect(cleaned("Job job_019b2f7a failed: http://discovery:8939/discovery timed out")).toBe("Job job_019b2f7a failed: http://discovery:8939/… timed out");
    expect(cleaned("\u001b[31mred\u001b[0m")).toBe("red");
    expect(cleaned("no ".repeat(500)).length).toBeLessThanOrEqual(300);
  });
});

describe("what went wrong", () => {
  it("counts the same thing once, says what it means, and leaves out what is ordinary", () => {
    const failed = (id: string) => engine("warning", "discovery.failed", "discovery refresh failed", { code: "discovery_unreachable", error: `timeout ${id}` });
    const troubles = troublesIn([log("engine", engine("info", "engine.started", "failed to find errors"), failed("a"), failed("b"), engine("warning", "discovery.inventory_skipped", "skipped"), engine("error", "new.event", "Something new", { error: "for sam@example.com" }))]);
    expect(troubles).toMatchObject([
      { program: "engine", means: null, text: "Something new: for [email]", count: 1 },
      { means: "The engine couldn’t read the list of GPU operators", count: 2, first: at(1), last: at(2), lines: [{ at: at(2), text: "discovery refresh failed: timeout b" }, { at: at(1) }] },
    ]);
  });

  it("reads level=… lines and plain ones, and never where in a program it was as a thing of its own", () => {
    const troubles = troublesIn([
      log("discovery", 'time=x level=INFO msg="error budget"', 'time=x level=ERROR msg="source dropped" error="too \\"large\\""', "panic: nil map", "    at failed (x.go:1)"),
      log("console", { text: "GET /console 200 with no error", error: false }, { text: " ⨯ Error: no room 12\n    at x", error: true }, { text: "[key-notices] Error: no room 13", error: true }),
    ]);
    expect(troubles.map(({ program, text, count }) => [program, count, text])).toEqual([
      ["discovery", 1, "panic: nil map"],
      ["console", 1, "Error: no room 13"],
      ["discovery", 1, expect.stringContaining("source dropped")],
      ["console", 1, "Error: no room 12 at x"],
    ]);
  });

  describe("a GPU operator that doesn't answer", () => {
    const failed = (place: number, kind: string) => `time=x level=WARN msg="discovery refresh failed" component=discovery source_index=${place} error_kind=${kind}`;
    const operators = ["https://zero.example:8936", "https://one.example/list", "https://two.example"];

    it("is named by its place in the list, each on its own, with why", () => {
      const troubles = troublesIn([{ ...log("discovery", failed(1, "timeout"), failed(2, "dns"), failed(1, "timeout"), failed(2, "dns"), failed(0, "odd")), operators }]);
      expect(troubles.map(({ means, count, unanswered }) => [means, count, unanswered?.why])).toEqual([
        ["zero.example isn’t answering", 1, null],
        ["two.example isn’t answering", 2, "Its address can’t be found"],
        ["one.example isn’t answering", 2, "It takes too long to answer"],
      ]);
      expect(troubles[1]?.lines.map(({ text }) => text)).toEqual(["discovery refresh failed: component=discovery, source_index=2, error_kind=dns"]);
    });

    it("isn't given a name that isn't known", () => {
      expect(troublesIn([log("discovery", failed(1, "dns"), failed(2, "dns"))]).map(({ means, unanswered }) => [means, unanswered?.operator])).toEqual([["A GPU operator isn’t answering", null], ["A GPU operator isn’t answering", null]]);
      expect(troublesIn([{ ...log("discovery", failed(9, "dns")), operators }])[0]?.unanswered?.operator).toBeNull();
    });

    it("comes after what is wrong here, however recent it is", () => {
      expect(troublesIn([log("engine", JSON.stringify({ level: "error", message: "no room" })), { ...log("discovery", failed(1, "dns"), failed(1, "dns")), operators }]).map(({ program }) => program)).toEqual(["engine", "discovery"]);
    });
  });

  it("shows the rest of a line only where nothing is about people, and hides what should never be there", () => {
    const line = JSON.stringify({ level: "error", msg: "stopped", api_key: "abc def ghi", owner: "sam@example.com", attempt: 2 });
    expect(troublesIn([log("discovery", line)])[0]?.text).toBe("stopped: api_key=[hidden], owner=[email], attempt=2");
    expect(troublesIn([log("engine", line)])[0]?.text).toBe("stopped");
  });

  it("forgets what is older than asked for", () => {
    expect(troublesIn([log("discovery", "error one", "error two")], Date.parse(at(1)))).toMatchObject([{ text: "error two" }]);
  });
});

describe("the operator client's reading of it", () => {
  const options = { provider: createMockProvider(), pricing: { creditsPerUsd: 100, default: 1, keptBack: false } };

  it("has sample data in mock-only mode, whatever it was given", async () => {
    const serverLogs = vi.fn(async () => []);
    const { data, source } = await createOperatorClient({ ...options, env: { MOCK_ONLY: "1" }, serverLogs }).getServerTroubles();
    expect(source).toBe("mock");
    expect(serverLogs).not.toHaveBeenCalled();
    expect(data).toMatchObject({ read: ["console", "engine", "discovery"], silent: [], troubles: [{ program: "engine", count: 8 }, { program: "console", count: 1 }] });
  });

  it("reads only the programs asked about, says which were silent, and has none unless it was given them", async () => {
    const serverLogs = async (): Promise<ServerLog[]> => [...mockServerLogs().filter(({ program }) => program !== "discovery"), { program: "discovery", state: "silent", started_at: null, lines: [] }];
    const client = createOperatorClient({ ...options, env: {}, serverLogs });
    expect((await client.getServerTroubles(["engine"])).data).toMatchObject({ read: ["engine"], silent: [], troubles: [{ program: "engine" }] });
    expect((await client.getServerTroubles()).data).toMatchObject({ read: ["console", "engine"], silent: ["discovery"] });
    expect((await createOperatorClient({ ...options, env: {} }).getServerTroubles()).data).toEqual({ troubles: [], read: [], silent: [] });
  });
});
