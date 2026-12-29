import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST } from "@/app/api/server-logs/ticket/route";
import { NextRequest } from "next/server";
import { restart, restartable, serverLogs } from ".";
import { ticketIsOurs, writeTicket } from "./ticket";

afterEach(() => {
  vi.unstubAllEnvs();
  delete (globalThis as { livepeerLog?: unknown }).livepeerLog;
});

const ask = (body: string) => POST(new NextRequest("http://localhost/api/server-logs/ticket", { method: "POST", body, headers: { "content-length": String(body.length) } }));

describe("the ticket a program's log is read with", () => {
  it("is good for one program, for half a minute", () => {
    const now = Date.now();
    const ticket = writeTicket("engine", "log", now);
    expect(ticketIsOurs("engine", "log", ticket, now)).toBe(true);
    expect(ticketIsOurs("discovery", "log", ticket, now)).toBe(false);
    expect(ticketIsOurs("engine", "restart", ticket, now)).toBe(false);
    expect(ticketIsOurs("engine", "anything", ticket, now)).toBe(false);
    expect(ticketIsOurs("engine", "log", ticket, now + 31_000)).toBe(false);
    expect(ticketIsOurs("engine", "log", `${now + 20_000}${ticket.slice(ticket.indexOf("."))}`, now)).toBe(false);
    for (const wrong of ["", ".", "..", "1.2.3", `${ticket}.x`, `${ticket}x`]) expect(ticketIsOurs("engine", "log", wrong, now)).toBe(false);
  });

  it("is vouched for by the instance that wrote it, and by nothing else said to it", async () => {
    expect((await ask(JSON.stringify({ program: "engine", action: "log", ticket: writeTicket("engine", "log") }))).status).toBe(204);
    expect((await ask(JSON.stringify({ program: "engine", action: "log", ticket: writeTicket("discovery", "log") }))).status).toBe(403);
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
    expect(ticketIsOurs("engine", "log", tickets[0]?.replace("Bearer ", "") ?? "")).toBe(true);
    expect(discovery).toMatchObject({ state: "silent", lines: [] });
  });

  it("says that nothing keeps them where that is so", async () => {
    expect((await serverLogs()).map(({ state }) => state)).toEqual(["off", "off", "off"]);
  });
});

describe("restarting a program", () => {
  it("asks its helper once, with a ticket for that, and says how it went", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const asked: string[] = [];
    let status = 204;
    const helper = createServer((request, response) => {
      const ticket = request.headers.authorization?.replace("Bearer ", "") ?? "";
      asked.push(`${request.method} ${request.url} ${ticketIsOurs("engine", "restart", ticket)} ${ticketIsOurs("engine", "log", ticket)}`);
      response.writeHead(status).end();
    });
    await new Promise<void>((resolve) => helper.listen(0, "127.0.0.1", resolve));
    vi.stubEnv("ENGINE_LOG_URL", `http://127.0.0.1:${(helper.address() as AddressInfo).port}`);
    vi.stubEnv("DISCOVERY_LOG_URL", "");
    expect(restartable()).toEqual(["engine"]);
    expect(await restart("engine")).toBe("restarted");
    expect(asked).toEqual(["POST /restart true false"]);
    status = 429;
    expect(await restart("engine")).toBe("too_soon");
    status = 403;
    expect(await restart("engine")).toBe("silent");
    helper.close();
    expect(await restart("discovery")).toBe("silent");
  });
});
