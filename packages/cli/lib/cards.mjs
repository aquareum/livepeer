/** Taking customers' cards: connects the owner's Stripe account with one key, and says how that is going (docs/card-payments.md). */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

const KEYS_PAGE = { test: "https://dashboard.stripe.com/test/apikeys", live: "https://dashboard.stripe.com/apikeys" };
/** What this command decides. Anything else in the file, such as the least that can be paid, is the owner's. */
const OURS = /^\s*(STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|TEST_PAYMENTS_ADD_FUNDS|TAKE_REAL_PAYMENTS)\s*=/;

/** Which kind of key this is, or what is wrong with it. Never says any of it back. */
export function kindOfKey(key) {
  const kind = /^(?:sk|rk)_(test|live)_[A-Za-z0-9_]{10,}$/.exec(key)?.[1];
  if (kind) return { kind };
  if (key.startsWith("pk_")) return { problem: "That's the publishable key. The secret key is the one beside it, which starts with sk_." };
  if (key.startsWith("whsec_")) return { problem: "That's a webhook's secret. The key needed here starts with sk_." };
  return { problem: "That isn't a Stripe secret key. It starts with sk_test_, or sk_live_ for real money." };
}

/** Whether Stripe takes this key, and lets it make the webhook. */
export async function askStripe(key, ask = fetch) {
  let response;
  try {
    response = await ask("https://api.stripe.com/v1/webhook_endpoints?limit=1", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  } catch {
    return "Stripe couldn't be reached from here. Check this machine's connection, then try again.";
  }
  if (response.ok) return null;
  if (response.status === 401) return "Stripe doesn't know that key. Copy it again: it may have been replaced.";
  if (response.status === 403) return "That key is restricted, and may not make a webhook. Give it write access to Webhook Endpoints and Checkout Sessions, and read access to Charges and Refunds, and Disputes, or use the secret key.";
  return `Stripe answered ${response.status}. Try again in a minute.`;
}

/** Writes the key where only the card payment service reads it. The webhook is that service's to make, so one made by hand is no longer needed. */
export function writeKey(file, key) {
  const kept = existsSync(file) ? readFileSync(file, "utf8").split("\n").filter((line) => line.trim() && !OURS.test(line)) : [];
  const allowed = key.includes("_live_") ? "TAKE_REAL_PAYMENTS=1" : "TEST_PAYMENTS_ADD_FUNDS=1";
  const made = `${file}.${randomBytes(4).toString("hex")}`;
  writeFileSync(made, `${[`STRIPE_SECRET_KEY=${key}`, allowed, ...kept].join("\n")}\n`, { mode: 0o600 });
  renameSync(made, file);
}

/** Asks for the key and what follows from it. Null when the owner would rather not. */
export async function askForKey({ terminal, say, sells, reachable, ask = fetch }) {
  say("Customers pay you by card on Stripe's page. The money goes to your own Stripe account, and your wallet still pays for the jobs.");
  say(`\nCopy the secret key from Stripe. To try it with no real money, use a test key:\n  ${KEYS_PAGE.test}\nFor real payments:\n  ${KEYS_PAGE.live}\n`);
  for (;;) {
    const key = (await terminal.secret("Stripe secret key (hidden as you paste): ")).trim();
    if (!key) return null;
    const { kind, problem } = kindOfKey(key);
    const wrong = problem ?? (await askStripe(key, ask));
    if (wrong) {
      say(`${wrong}\n`);
      continue;
    }
    say(
      kind === "live"
        ? "\nThis key takes real money from people's cards."
        : "\nThis is a test key. Nobody is charged, but credits bought with it are spent on real jobs, from your wallet. Use it only while everyone who can sign in is someone you trust.",
    );
    if (!sells) say("From now on, everyone who uses this instance needs credits, and new pages for prices and billing appear in your console.");
    if (!reachable) say("Stripe can't reach an instance with no domain. Payments still arrive when the customer comes back from Stripe's page, but refunds won't take credits back.");
    if (!/^y(es)?$/i.test(await terminal.ask("Start taking cards? (y/N) "))) return null;
    return { key, kind };
  }
}
