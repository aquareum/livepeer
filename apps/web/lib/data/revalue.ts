import "server-only";

import { MAX_SPENDING_LIMIT } from "@livepeer/api-client";
import { eq, isNotNull, schema, sql, type Database } from "@livepeer/db";

type Column = Parameters<typeof isNotNull>[0];
const { agentConnections, agentSpending, apiKeys, apiKeySpending, instanceSettings } = schema;

/**
 * Keeps what is saved in credits worth the same when a dollar becomes `factor` times as many of them: spending limits, what
 * has counted against them, the rules for everyone's keys and what a key's first call cost. Balances are kept in dollars.
 * It runs in the transaction that saves the rate, so neither is ever there without the other.
 */
export async function revalueCredits(tx: Pick<Database, "update">, factor: number): Promise<void> {
  const by = sql`${String(factor)}::numeric`;
  // A limit is whole, and never becomes none at all.
  const limit = (held: Column) => sql`greatest(1, least(${MAX_SPENDING_LIMIT}::numeric, round(${held} * ${by})))::integer`;
  const inside = (document: Column, key: string) => sql`jsonb_set(${document}, ${`{${key}}`}::text[], to_jsonb(greatest(1, least(${MAX_SPENDING_LIMIT}::numeric, round((${document}->>${key}::text)::numeric * ${by})))))`;
  for (const holders of [agentConnections, apiKeys]) {
    await tx.update(holders).set({ limitCredits: limit(holders.limitCredits) }).where(isNotNull(holders.limitCredits));
    await tx.update(holders).set({ dailyLimitCredits: limit(holders.dailyLimitCredits) }).where(isNotNull(holders.dailyLimitCredits));
  }
  for (const spending of [agentSpending, apiKeySpending]) await tx.update(spending).set({ credits: sql`round(${spending.credits} * ${by}, 4)` });
  await tx
    .update(apiKeys)
    .set({ firstCall: sql`jsonb_set(${apiKeys.firstCall}, '{credits_charged}', to_jsonb(round((${apiKeys.firstCall}->>'credits_charged')::numeric * ${by}, 4)))` })
    .where(sql`${apiKeys.firstCall}->>'credits_charged' is not null`);
  await tx
    .update(instanceSettings)
    .set({ settings: inside(instanceSettings.settings, "limitCredits") })
    .where(sql`${eq(instanceSettings.id, "key-rules")} and ${instanceSettings.settings}->>'limitCredits' is not null`);
}
