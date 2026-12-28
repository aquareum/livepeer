import path from "node:path";

import { createPool } from "@livepeer/db/pool";
import { migrate } from "@livepeer/db/migrate";
import { drizzle } from "drizzle-orm/node-postgres";

import { createCredit, type Log } from "./credit";
import { createEngine } from "./engine";
import { decimalOfCents } from "./money";
import { createReversal } from "./reversal";
import * as schema from "./schema";
import { createCardServer, createWaitingServer } from "./server";
import { portOf, readSettings, SettingsError, waitsForKey } from "./settings";
import { createStore } from "./store";
import { createPayments } from "./stripe";
import { createWebhook, webhookKey } from "./webhook";

const RETRY_EVERY_MS = 15_000;
const USAGE = "usage: card-payments [serve | status | stuck | retry <pi_…>]\n";

/** One line of JSON each, for whatever keeps the host's logs. */
const log: Log = (level, message, about = {}) => {
  process[level === "error" ? "stderr" : "stdout"].write(`${JSON.stringify({ at: new Date().toISOString(), level, message, ...about })}\n`);
};

async function main(): Promise<number | null> {
  const [command = "serve", id] = process.argv.slice(2);
  if (!["serve", "status", "stuck", "retry"].includes(command) || (command === "retry" && !/^pi_\w+$/.test(id ?? ""))) {
    process.stderr.write(USAGE);
    return 2;
  }
  if (command === "serve" && waitsForKey(process.env)) {
    const port = portOf(process.env);
    const waiting = createWaitingServer();
    for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => waiting.close());
    waiting.listen(port, () => log("info", "waiting for a Stripe key: set STRIPE_SECRET_KEY and start this again", { port }));
    return null;
  }
  const settings = readSettings(process.env);
  const { livemode } = settings;
  const pool = createPool(settings.databaseUrl);
  const store = createStore(drizzle(pool, { schema }));
  const engine = createEngine({ url: settings.engineUrl, privateUrl: settings.enginePrivateUrl, token: settings.clearinghouseToken });
  const credit = createCredit({ store, engine, log });
  const payments = createPayments({ key: settings.stripeKey, webhookSecret: settings.stripeWebhookSecret, livemode });
  const reversal = createReversal({ store, engine, payments, credit, livemode, log });

  if (command === "status") {
    // The running service is asked, since only it knows whether Stripe can tell it anything.
    const running = await fetch(`http://127.0.0.1:${settings.port}/healthz`, { signal: AbortSignal.timeout(5_000) }).then((answer) => answer.json() as Promise<{ stripe?: string; webhook?: string }>).catch(() => null);
    if (running?.webhook) process.stdout.write(`${JSON.stringify({ stripe: running.stripe, webhook: running.webhook, payments: await store.counts(livemode) })}\n`);
    await pool.end();
    return running?.webhook ? 0 : 1;
  }
  if (command === "stuck") {
    for (const row of await store.notAdded()) {
      const standing = row.state === "needs_person" ? "needs a person" : "being tried again";
      process.stdout.write(`${row.paymentIntentId}  $${decimalOfCents(Number(row.amountUsdMicros / 10_000n))}  ${row.tenantId}${row.accountId ? ` for ${row.accountId}` : ""}  ${row.createdAt.toISOString()}  ${standing}${row.lastError ? `: ${row.lastError}` : ""}\n`);
    }
    for (const row of await store.notReversed()) {
      const standing = row.state === "needs_person" ? "needs a person" : "being tried again";
      process.stdout.write(`${row.paymentIntentId}  ${row.kind === "take" ? "refunded or disputed" : "refund or dispute undone"}  ${row.tenantId} for ${row.accountId}  ${row.createdAt.toISOString()}  ${standing}${row.lastError ? `: ${row.lastError}` : ""}\n`);
    }
    await pool.end();
    return 0;
  }
  if (command === "retry") {
    const row = await credit.retry({ livemode, paymentIntentId: id ?? "" });
    const undone = await reversal.retry({ livemode, paymentIntentId: id ?? "" });
    if (undone) process.stdout.write(`Its refund or dispute is ${undone.state}${undone.lastError ? `: ${undone.lastError}` : ""}\n`);
    process.stdout.write(row ? `${row.paymentIntentId} is ${row.state}${row.lastError ? `: ${row.lastError}` : ""}\n` : "There is no such payment.\n");
    await pool.end();
    return row && ["added", "refunded"].includes(row.state) && (!undone || undone.state === "done") ? 0 : 1;
  }

  await migrate({ url: settings.databaseUrl, folder: process.env.MIGRATIONS_DIR ?? path.resolve("migrations") });
  const ready = async () => void (await pool.query("select 1"));
  const byHand = settings.stripeWebhookSecret !== null;
  const webhook = createWebhook({ payments, address: settings.webhookUrl, stripeKey: settings.stripeKey, byHand, log });
  if (!byHand && !settings.webhookUrl) log("error", "Stripe can't reach this service, so a payment is added when its payer comes back, and refunds aren't noticed: set WEBHOOK_URL to its https address");
  const server = createCardServer({ engine, payments, credit, reversal, ready, limits: settings, customersPay: settings.customersPay, livemode, webhookKey: byHand ? null : webhookKey(settings.stripeKey), webhook: webhook.state, log });

  let stopping = false;
  let timer: NodeJS.Timeout | undefined;
  const look = async () => {
    await webhook.ensure().catch((error: unknown) => log("error", "couldn't set up Stripe's webhook", { reason: error instanceof Error ? error.name : "unknown" }));
    await credit.retryDue().catch((error: unknown) => log("error", "couldn't look for payments to try again", { reason: error instanceof Error ? error.name : "unknown" }));
    await reversal.retryDue().catch((error: unknown) => log("error", "couldn't look for refunds to try again", { reason: error instanceof Error ? error.name : "unknown" }));
    if (!stopping) timer = setTimeout(() => void look(), RETRY_EVERY_MS);
  };
  void look();
  const stop = () => {
    stopping = true;
    clearTimeout(timer);
    server.close(() => void pool.end());
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  server.listen(settings.port, () => log("info", "taking card payments", { port: settings.port, stripe: livemode ? "live" : "test" }));
  return null;
}

main().then(
  (code) => {
    if (code !== null) process.exitCode = code;
  },
  (error: unknown) => {
    log("error", error instanceof SettingsError ? error.message : "couldn't start", error instanceof SettingsError ? {} : { reason: error instanceof Error ? error.message : "unknown" });
    process.exit(1);
  },
);
