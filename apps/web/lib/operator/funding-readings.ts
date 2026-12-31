import "server-only";

import type { FundingReading, Grant } from "@livepeer/api-client";
import { and, eq, isNull, schema, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { env } from "../env";

const { fundingReadings } = schema;
const mockOnly = (): boolean => env("MOCK_ONLY") === "1" || env("MOCK_ONLY") === "true";

/** What the sample funds were given and when, as the mock provider has them now. Nothing made up goes into the database. */
const SAMPLE: ReadonlyArray<FundingReading> = [
  { grant_id: "grt_launch", seen_at: "2026-08-19T08:45:00Z", funded_usd: 0, eth: null },
  { grant_id: "grt_launch", seen_at: "2026-08-19T09:10:00Z", funded_usd: 500, eth: "0.2500" },
  { grant_id: "grt_studio_partners", seen_at: "2026-10-01T12:00:00Z", funded_usd: 500, eth: "0.2500" },
  { grant_id: "grt_studio_partners", seen_at: "2026-11-04T15:20:00Z", funded_usd: 1000, eth: "0.2500" },
  { grant_id: "grt_studio_partners", seen_at: "2026-11-19T10:05:00Z", funded_usd: 1200, eth: "0.1000" },
];
const sample = globalThis as typeof globalThis & { livepeerSampleReadings?: FundingReading[] };

const store = storeOver((db: Database) => ({
  async list(): Promise<FundingReading[]> {
    return (await db.select().from(fundingReadings)).map((row) => ({ grant_id: row.grantId, seen_at: row.seenAt.toISOString(), funded_usd: Number(row.fundedUsd), eth: row.eth }));
  },
  async note(readings: ReadonlyArray<FundingReading>): Promise<void> {
    await db.insert(fundingReadings).values(readings.map((entry) => ({ grantId: entry.grant_id, fundedUsd: entry.funded_usd.toFixed(6), seenAt: new Date(entry.seen_at), eth: entry.eth }))).onConflictDoNothing();
    // Someone may have looked between the raise and this, and written down the total without what it was paid with.
    for (const { grant_id: grant, funded_usd: usd, eth } of readings) {
      if (eth) await db.update(fundingReadings).set({ eth }).where(and(eq(fundingReadings.grantId, grant), eq(fundingReadings.fundedUsd, usd.toFixed(6)), isNull(fundingReadings.eth)));
    }
  },
}));

export const listFundingReadings = async (): Promise<FundingReading[]> => (mockOnly() ? [...(sample.livepeerSampleReadings ??= [...SAMPLE])] : store().list());

/**
 * Writes down what each fund has been given in all, where that isn't what it was, so that a statement can say when money
 * came in. `eth` is how much ETH the rise was. It is beside whatever is being done and never stops it: one that couldn't be
 * written is written the next time anyone looks, with that day's date.
 */
export async function noteFunding(grants: ReadonlyArray<Pick<Grant, "id" | "funded">>, eth: string | null = null, now = new Date()): Promise<void> {
  try {
    const known = await listFundingReadings();
    const most = new Map<string, number>();
    for (const { grant_id: grant, funded_usd: usd } of known) most.set(grant, Math.max(usd, most.get(grant) ?? 0));
    const changed = grants
      .filter(({ funded }) => funded.currency.toUpperCase() === "USD" && Number.isFinite(Number(funded.amount)))
      .map(({ id, funded }): FundingReading => ({ grant_id: id, seen_at: now.toISOString(), funded_usd: Number(funded.amount), eth }))
      .filter((entry) => !most.has(entry.grant_id) || entry.funded_usd > (most.get(entry.grant_id) ?? 0) || (eth !== null && entry.funded_usd === most.get(entry.grant_id)));
    if (changed.length === 0) return;
    if (mockOnly()) {
      const rises = changed.filter((entry) => entry.funded_usd !== most.get(entry.grant_id));
      const paid = (kept: FundingReading) => changed.find((entry) => entry.grant_id === kept.grant_id && entry.funded_usd === kept.funded_usd)?.eth ?? null;
      sample.livepeerSampleReadings = [...known.map((kept) => ({ ...kept, eth: kept.eth ?? paid(kept) })), ...rises];
    } else await store().note(changed);
  } catch (error) {
    console.error(`[statements] what was added couldn't be written down, and will be tried again: ${error instanceof Error ? error.message : "unknown"}`);
  }
}
