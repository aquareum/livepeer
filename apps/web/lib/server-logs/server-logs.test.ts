import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST } from "@/app/api/server-logs/ticket/route";
import { NextRequest } from "next/server";
import { serverLogs } from ".";
import { ticketIsOurs, writeTicket } from "./ticket";

afterEach(() => {
  vi.unstubAllEnvs();
  delete (globalThis as { livepeerLog?: unknown }).livepeerLog;
});

const ask = (body: string) => POST(new NextRequest("http://localhost/api/server-logs/ticket", { method: "POST", body, headers: { "content-length": String(body.length) } }));

describe("the ticket a program's log is read with", () => {
  it("is good for one program, for half a minute", () => {
    const now = Date.now();
    const ticket = writeTicket("engine", now);
    expect(ticketIsOurs("engine", ticket, now)).toBe(true);
    expect(ticketIsOurs("discovery", ticket, now)).toBe(false);
    expect(ticketIsOurs("engine", ticket, now + 31_000)).toBe(false);
    expect(ticketIsOurs("engine", `${now + 20_000}${ticket.slice(ticket.indexOf("."))}`, now)).toBe(false);
    for (const wrong of ["", ".", "..", "1.2.3", `${ticket}.x`, `${ticket}x`]) expect(ticketIsOurs("engine", wrong, now)).toBe(false);
  });

  it("is vouched for by the instance that wrote it, and by nothing else said to it", async () => {
    expect((await ask(JSON.stringify({ program: "engine", ticket: writeTicket("engine") }))).status).toBe(204);
    expect((await ask(JSON.stringify({ program: "engine", ticket: writeTicket("discovery") }))).status).toBe(403);
    for (const body of ["", "null", "{}", '{"program":["engine"],"ticket":1}']) expect((await ask(body)).status).toBe(403);
    expect((await ask("x".repeat(2000))).status).toBe(413);
  });
});

describe("the programs' logs", () => {
  it("reads its own and a helper's, and says which didn't answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const tickets: string[] = [];
    const helper = createServer((request, response) => {
      tickets.push(request.headers.authorization ?? "");
      response.setHeader("content-type", "application/json").end(JSON.stringify({ started_at: "2026-12-29T12:00:00Z", lines: [{ at: "2026-12-29T12:01:00.123456789Z", text: "hello" }, { at: "never", text: "no" }, { at: "2026-12-29T12:01:00Z", text: 5 }] }));
    });
    await new Promise<void>((resolve) => helper.listen(0, "127.0.0.1", resolve));
    vi.stubEnv("ENGINE_LOG_URL", `http://127.0.0.1:${(helper.address() as AddressInfo).port}`);
    vi.stubEnv("DISCOVERY_LOG_URL", "http://127.0.0.1:1");
    (globalThis as { livepeerLog?: unknown }).livepeerLog = { startedAt: "2026-12-29T11:00:00Z", lines: [{ at: "2026-12-29T11:00:01Z", text: "own", error: true }] };
    const [own, engine, discovery] = await serverLogs();
    helper.close();
    expect(own).toMatchObject({ program: "console", state: "read", lines: [{ text: "own" }] });
    expect(engine).toMatchObject({ state: "read", lines: [{ at: "2026-12-29T12:01:00.123Z", text: "hello" }] });
    expect(engine?.lines).toHaveLength(1);
    expect(ticketIsOurs("engine", tickets[0]?.replace("Bearer ", "") ?? "")).toBe(true);
    expect(discovery).toMatchObject({ state: "silent", lines: [] });
  });

  it("says that nothing keeps them where that is so", async () => {
    expect((await serverLogs()).map(({ state }) => state)).toEqual(["off", "off", "off"]);
  });
});
