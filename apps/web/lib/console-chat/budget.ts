import "server-only";

import { CONSOLE_CHAT_ACCOUNT, NotAvailable, dateIn, type Allocation, type Grant, type Money, type PaymentProvider } from "@livepeer/api-client";

import { OWNER_ID, onePersons } from "../auth/desktop";
import { builderAccess, builderKeyFor } from "../builder-keys";
import { paymentProvider } from "../operator/client";

/** What the chat's account starts with out of Funding, and is given again when it runs low, once a day at most. */
const PORTION: Money = { amount: "5.00", currency: "USD" };
const LOW_USD = 0.25;

/** How long an account found to have enough is taken to have it still. */
const KEPT_MS = 60_000;
let kept: { at: number; key: Promise<string> } | null = null;

const refuse = (words: string): never => {
  throw new NotAvailable("chat", words);
};

/** The grant with room for one portion, or null. */
const grantFor = (grants: ReadonlyArray<Grant>): string | null => grants.find((grant) => Number(grant.funded.amount) - Number(grant.allocated.amount) >= Number(PORTION.amount))?.id ?? null;

/**
 * Sees that the chat's account has something to spend. The addition is named after the day, so the provider adds it once
 * however many people ask at the same moment, and nobody can spend more than two portions in a day by asking a lot.
 */
export async function keepFunded(budgets: Pick<PaymentProvider["budgets"], "topUpAllocation">, account: Allocation, now = new Date()): Promise<void> {
  if (account.status !== "active") return refuse("The console’s chat is suspended, so it can’t answer.");
  if (Number(account.available.amount) >= LOW_USD) return;
  const added = await budgets.topUpAllocation(CONSOLE_CHAT_ACCOUNT, PORTION, `console-chat-${dateIn("UTC", now)}`).catch(() => null);
  if (!added && Number(account.available.amount) <= 0) return refuse("There isn’t enough in Funding to pay for answers. Add money on the Funding page.");
  if (added && Number(added.available.amount) <= 0) return refuse("The chat has used what it may spend today. It can answer again tomorrow.");
}

async function open(): Promise<string> {
  // All there is to spend is the one person's, so answers come out of it too.
  if (onePersons()) return (await builderKeyFor({ userId: OWNER_ID })) ?? refuse("The chat couldn’t open its budget. System says what to check.");
  const { budgets } = await paymentProvider();
  const existing = await budgets.getAllocation(CONSOLE_CHAT_ACCOUNT);
  const grantId = existing ? null : grantFor(await budgets.listGrants());
  if (!existing && !grantId) return refuse("There isn’t enough in Funding to pay for answers. Add money on the Funding page.");
  if (existing) await keepFunded(budgets, existing);
  const access = await builderAccess({ newAccounts: grantId ? { grantId, allowance: PORTION } : null, label: "Console chat" });
  if (!access) return refuse("This gateway can’t pay for answers yet. Set up payments on the Funding page.");
  const result = await access.keyFor({ id: CONSOLE_CHAT_ACCOUNT });
  if (result.ok) return result.token;
  console.error(`[console-chat] no engine key (${result.problem}): ${result.detail}`);
  return refuse("The chat couldn’t open its budget. System says what to check.");
}

/** The engine key answers are paid with: the chat's own, out of Funding, made the first time anyone asks something. */
export function answersKey(now = Date.now()): Promise<string> {
  if (kept && now - kept.at < KEPT_MS) return kept.key;
  const entry = { at: now, key: open() };
  kept = entry;
  entry.key.catch(() => {
    if (kept === entry) kept = null;
  });
  return entry.key;
}
