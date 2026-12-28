import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST } from "./route";

const send = (body: string, headers: Record<string, string> = { "stripe-signature": "t=1,v1=abc" }, search = "") =>
  POST(new NextRequest(`https://acme.test/api/card-payments/webhook${search}`, { method: "POST", body, headers }));

describe("Stripe's messages", () => {
  let service: Server;
  let heard: Array<{ url: string | undefined; signature: string | string[] | undefined; body: string; cookie: string | undefined }>;
  let status: number;

  beforeEach(async () => {
    heard = [];
    status = 200;
    service = createServer((request, response) => {
      let body = "";
      request.on("data", (part: Buffer) => (body += part.toString()));
      request.on("end", () => {
        heard.push({ url: request.url, signature: request.headers["stripe-signature"], body, cookie: request.headers.cookie });
        response.writeHead(status).end("{}");
      });
    });
    await new Promise<void>((resolve) => service.listen(0, "127.0.0.1", resolve));
    vi.stubEnv("CUSTOMER_PAYMENTS_URL", `http://127.0.0.1:${(service.address() as AddressInfo).port}`);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    service.close();
  });

  it("carry the key of the address Stripe was given, and nothing else in it", async () => {
    await send("{}", undefined, "?key=abc123&other=1");
    expect(heard[0]!.url).toBe("/stripe/webhook?key=abc123");
  });

  it("reach the card payment service as they were sent, with nothing else of the request", async () => {
    const body = '{ "id": "evt_1",  "é": 1 }';
    expect((await send(body, { "stripe-signature": "t=1,v1=abc", cookie: "aq_session=secret" })).status).toBe(200);
    expect(heard).toEqual([{ url: "/stripe/webhook", signature: "t=1,v1=abc", body, cookie: undefined }]);
  });

  it("are answered as the service answered, so that Stripe sends a failed one again", async () => {
    status = 500;
    expect((await send("{}")).status).toBe(500);
    await new Promise((resolve) => service.close(resolve));
    expect((await send("{}")).status).toBe(503);
  });

  it("are refused unsigned, too large, or where no cards are taken", async () => {
    expect((await send("{}", {})).status).toBe(404);
    expect((await send("x".repeat(256 * 1024 + 1))).status).toBe(413);
    vi.stubEnv("CUSTOMER_PAYMENTS_URL", "");
    expect((await send("{}")).status).toBe(404);
    expect(heard).toEqual([]);
  });
});
