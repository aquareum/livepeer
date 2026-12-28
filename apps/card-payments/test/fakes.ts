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
  /** Each account's credit. One is there from the first time it is asked about, as a new customer's starting budget is. */
  const accounts = new Map<string, { id: number; state: "open" | "paused" | "revoked"; label: string }>();
  const accountOf = (tenantId: string, accountId: string) => {
    const key = `${tenantId}/${accountId}`;
    if (!accounts.has(key)) accounts.set(key, { id: 1, state: "open", label: "Jo" });
    return { key, account: accounts.get(key)! };
  };
  /** What to answer instead, in turn. `lost` does it and then says it isn't known; `ok` just does it. */
  const next: Array<AddResult | "lost" | "ok"> = [];
  const engine: Engine = {
    async tenantOf(token) {
      return token.startsWith("lpk_tenant_") ? { id: token.slice(4).replace(/_admin$/, ""), name: "Acme Video", freeUsdMicros: 100_000_000n } : null;
    },
    givesCredit: async (token) => token.endsWith("_admin"),
    async addCredit(tenantId, accountId, amount, ref) {
      const { key, account } = accountOf(tenantId, accountId);
      if (account.state === "revoked") return { kind: "refused", detail: "The account's credit was ended before this was added" };
      return engine.addFunds(key, amount, ref);
    },
    async creditOf(tenantId, accountId) {
      const { key, account } = accountOf(tenantId, accountId);
      return { allocationId: `alloc_${account.id}`, label: account.label, state: account.state, leftUsdMicros: account.state === "revoked" ? 0n : (funds.get(key) ?? 0n), keptElsewhere: false };
    },
    async endCredit(tenantId, accountId) {
      const { key, account } = accountOf(tenantId, accountId);
      const answer = next.shift();
      if (answer && typeof answer !== "string") return answer;
      account.state = "revoked";
      funds.set(key, 0n);
      return answer === "lost" ? { kind: "later", detail: "The engine didn't answer" } : { kind: "added" };
    },
    async allotCredit(tenantId, accountId, amount, label, ref) {
      const { key, account } = accountOf(tenantId, accountId);
      asked.push(ref);
      const answer = next.shift();
      if (answer && typeof answer !== "string") return answer;
      if (!refs.has(ref)) {
        if (account.state !== "revoked") return { kind: "other" };
        Object.assign(account, { id: account.id + 1, state: "open", label });
        funds.set(key, amount);
        refs.set(ref, amount);
      }
      return answer === "lost" ? { kind: "later", detail: "The engine didn't answer" } : { kind: "added" };
    },
    async pauseCredit(tenantId, accountId) {
      accountOf(tenantId, accountId).account.state = "paused";
      return { kind: "added" };
    },
    async addFunds(tenantId, amount, ref) {
      asked.push(ref);
      const answer = next.shift();
      if (answer && typeof answer !== "string") return answer;
      if (!refs.has(ref)) funds.set(tenantId, (funds.get(tenantId) ?? 0n) + amount);
      refs.set(ref, amount);
      return answer === "lost" ? { kind: "later", detail: "The engine didn't answer" } : { kind: "added" };
    },
  };
  return {
    engine,
    next,
    asked,
    funds: (tenantId: string) => funds.get(tenantId) ?? 0n,
    spend: (key: string, amount: bigint) => funds.set(key, (funds.get(key) ?? 0n) - amount),
    account: (tenantId: string, accountId: string) => accountOf(tenantId, accountId).account,
  };
}

/** Stripe's checkout sessions over HTTP, so that Stripe's own library is what talks to it. */
export async function fakeStripe() {
  const sessions = new Map<string, Record<string, unknown>>();
  const byKey = new Map<string, string>();
  const requests: URLSearchParams[] = [];
  const refunds: Array<{ amount: number; status: string; payment_intent: string }> = [];
  const webhooks: Array<{ id: string; url: string; status: string; enabled_events: string[] }> = [];
  const refuseWebhooks = { on: false };
  const disputes: Array<{ amount: number; status: string; payment_intent: string }> = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += String(part);
    const answer = (status: number, value: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    const listed = /^\/v1\/(refunds|disputes|checkout\/sessions)\?.*payment_intent=(\w+)/.exec(request.url ?? "");
    if (request.method === "GET" && listed) {
      const all: Array<{ payment_intent?: unknown }> = listed[1] === "refunds" ? refunds : listed[1] === "disputes" ? disputes : [...sessions.values()];
      return answer(200, { object: "list", has_more: false, url: "/", data: all.filter(({ payment_intent }) => payment_intent === listed[2]) });
    }
    if (/^\/v1\/webhook_endpoints/.test(request.url ?? "")) {
      if (refuseWebhooks.on) return answer(403, { error: { type: "invalid_request_error", message: "The key rk_test_*** does not have the required permissions" } });
      if (request.method === "GET") return answer(200, { object: "list", has_more: false, url: "/", data: webhooks });
      const form = new URLSearchParams(body);
      const events = [...form].filter(([name]) => name.startsWith("enabled_events")).map(([, value]) => value);
      const made = webhooks.find(({ id }) => request.url!.endsWith(`/${id}`)) ?? { id: `we_${webhooks.length + 1}`, url: "", status: "enabled", enabled_events: [] };
      if (!webhooks.includes(made)) webhooks.push(made);
      Object.assign(made, { url: form.get("url"), enabled_events: events, ...(form.get("disabled") === "false" ? { status: "enabled" } : {}) });
      return answer(200, made);
    }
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
    refunds,
    disputes,
    webhooks,
    refuseWebhooks,
    options: { host: "127.0.0.1", port, protocol: "http", maxNetworkRetries: 0 } as const,
    pay(id: string, change: Record<string, unknown> = {}) {
      Object.assign(sessions.get(id)!, { status: "complete", payment_status: "paid", payment_intent: `pi_${id}` }, change);
    },
    /** Stripe's word that something came of a payment after it was made. */
    reversal(paymentIntentId: string, type = "charge.refunded") {
      const payload = JSON.stringify({ id: "evt_2", object: "event", type, livemode: false, data: { object: { id: "ch_1", payment_intent: paymentIntentId } } });
      return { payload, signature: signer.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET }) };
    },
    /** A message as Stripe would send it, signed. */
    message(id: string, { type = "checkout.session.completed", livemode = false, secret = WEBHOOK_SECRET, timestamp }: { type?: string; livemode?: boolean; secret?: string; timestamp?: number } = {}) {
      const payload = JSON.stringify({ id: "evt_1", object: "event", type, livemode, data: { object: { id, object: "checkout.session" } } });
      return { payload, signature: signer.webhooks.generateTestHeaderString({ payload, secret, ...(timestamp ? { timestamp } : {}) }) };
    },
  };
}
