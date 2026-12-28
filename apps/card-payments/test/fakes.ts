import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import Stripe from "stripe";

import type { AddResult, Engine } from "../src/engine";
import * as schema from "../src/schema";
import { createStore } from "../src/store";

export const WEBHOOK_SECRET = "whsec_test";

export async function testStore() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(import.meta.dirname, "../migrations") });
  return { store: createStore(db), client };
}

export const listen = async (server: Server): Promise<number> => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return (server.address() as AddressInfo).port;
};

/** A clearinghouse that adds each reference once, as the engine's does, and answers however it is told to. */
export function fakeEngine() {
  const refs = new Map<string, bigint>();
  const funds = new Map<string, bigint>();
  const asked: string[] = [];
  /** What to answer instead, in turn. `lost` adds the money and then says it isn't known. */
  const next: Array<AddResult | "lost"> = [];
  const engine: Engine = {
    async tenantOf(token) {
      return token.startsWith("lpk_tenant_") ? { id: token.slice(4).replace(/_admin$/, ""), name: "Acme Video", freeUsdMicros: 100_000_000n } : null;
    },
    givesCredit: async (token) => token.endsWith("_admin"),
    async addCredit(tenantId, accountId, amount, ref) {
      return engine.addFunds(`${tenantId}/${accountId}`, amount, ref);
    },
    async addFunds(tenantId, amount, ref) {
      asked.push(ref);
      const answer = next.shift();
      if (answer && answer !== "lost") return answer;
      if (!refs.has(ref)) funds.set(tenantId, (funds.get(tenantId) ?? 0n) + amount);
      refs.set(ref, amount);
      return answer === "lost" ? { kind: "later", detail: "The engine didn't answer" } : { kind: "added" };
    },
  };
  return { engine, next, asked, funds: (tenantId: string) => funds.get(tenantId) ?? 0n };
}

/** Stripe's checkout sessions over HTTP, so that Stripe's own library is what talks to it. */
export async function fakeStripe() {
  const sessions = new Map<string, Record<string, unknown>>();
  const byKey = new Map<string, string>();
  const requests: URLSearchParams[] = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += String(part);
    const answer = (status: number, value: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    const id = /^\/v1\/checkout\/sessions\/(\w+)$/.exec(request.url ?? "")?.[1];
    if (request.method === "GET" && id) {
      const session = sessions.get(id);
      return session ? answer(200, session) : answer(404, { error: { type: "invalid_request_error", code: "resource_missing", message: "No such session" } });
    }
    const form = new URLSearchParams(body);
    requests.push(form);
    const key = String(request.headers["idempotency-key"]);
    const made = byKey.get(key) ?? `cs_test_${sessions.size + 1}`;
    if (!byKey.has(key)) {
      byKey.set(key, made);
      sessions.set(made, {
        id: made,
        object: "checkout.session",
        url: `https://checkout.stripe.test/${made}`,
        mode: form.get("mode"),
        status: "open",
        payment_status: "unpaid",
        payment_intent: null,
        livemode: false,
        currency: "usd",
        amount_total: Number(form.get("line_items[0][price_data][unit_amount]")),
        metadata: { purpose: form.get("metadata[purpose]"), tenant_id: form.get("metadata[tenant_id]"), amount_usd: form.get("metadata[amount_usd]"), ...(form.has("metadata[account_id]") ? { account_id: form.get("metadata[account_id]"), adds_usd: form.get("metadata[adds_usd]") } : {}) },
      });
    }
    return answer(200, sessions.get(made));
  });
  const port = await listen(server);
  const signer = new Stripe("sk_test_signer");
  return {
    server,
    sessions,
    requests,
    options: { host: "127.0.0.1", port, protocol: "http", maxNetworkRetries: 0 } as const,
    pay(id: string, change: Record<string, unknown> = {}) {
      Object.assign(sessions.get(id)!, { status: "complete", payment_status: "paid", payment_intent: `pi_${id}` }, change);
    },
    /** A message as Stripe would send it, signed. */
    message(id: string, { type = "checkout.session.completed", livemode = false, secret = WEBHOOK_SECRET, timestamp }: { type?: string; livemode?: boolean; secret?: string; timestamp?: number } = {}) {
      const payload = JSON.stringify({ id: "evt_1", object: "event", type, livemode, data: { object: { id, object: "checkout.session" } } });
      return { payload, signature: signer.webhooks.generateTestHeaderString({ payload, secret, ...(timestamp ? { timestamp } : {}) }) };
    },
  };
}
