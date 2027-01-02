import { createApiKeys, memoryApiKeyStore, type ApiKeyRecord, type ApiKeys } from "../api-keys";
import { createKeyNotices, memoryKeyNoticeStore, type KeyNotices } from "../key-notices";
import { memoryCustomerJobs, type CustomerJobStore } from "../customer-jobs";
import type { UsageEntry } from "../provider/types";
import { sampleCost } from "./offerings";
import { shared } from "./shared";

const HOUR = 3600_000;

/**
 * Two shared keys of a sample instance: who made each, what it runs, how many jobs it ran and how many hours
 * ago each was, all within the days the engine's sample list reaches back.
 */
const SEED = [
  { name: "website", label: "Website backend", prefix: "lpi_Bk5r", createdAt: "2026-11-04T10:15:00Z", madeBy: "usr_demo_sam", apps: ["text-to-image", "image-edit", "text-to-image", "chat"], jobs: 40, hoursAgo: (index: number) => 0.6 + index * 2.9 },
  { name: "nightly", label: "Nightly renders", prefix: "lpi_n8Vd", createdAt: "2026-12-05T15:40:00Z", madeBy: "usr_demo_priya", apps: ["image-to-video", "text-to-video"], jobs: 15, hoursAgo: (index: number) => 9 + Math.floor(index / 3) * 24 + (index % 3) * 0.4 },
] as const;
const accountOf = (name: string) => `shared-key-${name}`;

/** What the sample shared keys ran. The engine's sample list has the same jobs, each under the key's own account. */
export function mockSharedKeyRuns(): UsageEntry[] {
  const now = Math.floor(Date.now() / HOUR) * HOUR;
  return SEED.flatMap(({ name, apps, jobs, hoursAgo }, which) =>
    Array.from({ length: jobs }, (_, index): UsageEntry => {
      const app = apps[index % apps.length] as string;
      const wholesale = sampleCost(app);
      return {
        id: `0195${(which * 256 + index).toString(16).padStart(4, "0")}-7c2e-7a10-9f3b-${(0xc1b2c3d4e5 + index * 977).toString(16).padStart(12, "0")}`,
        user_id: accountOf(name),
        member_id: null,
        key_id: `key_${name}`,
        app,
        wholesale: { amount: wholesale.toFixed(6), currency: "USD" },
        credits: Math.ceil(wholesale * 100),
        status: index % 17 === 11 ? "failed_after_payment" : "delivered",
        created_at: new Date(now - hoursAgo(index) * HOUR).toISOString(),
      };
    }),
  );
}

/** What each sample shared key has spent, for its budget to agree with its jobs. */
export function mockSharedKeySpending(): Map<string, number> {
  const spent = new Map<string, number>();
  for (const run of mockSharedKeyRuns()) spent.set(run.user_id, (spent.get(run.user_id) ?? 0) + Number(run.wholesale.amount));
  return spent;
}

/** Who the website's jobs were for, by its own ids. It left some unsaid. */
const CUSTOMERS = ["team-harbor", "team-elmwood", "team-harbor", "team-quayside", "team-harbor", null, "team-elmwood", "team-orchard"];

/** What the sample shared keys' jobs cost and who each was for. The nightly renders are for nobody in particular. */
export const mockCustomerJobs = (): CustomerJobStore =>
  shared("customer-jobs", () =>
    memoryCustomerJobs(
      mockSharedKeyRuns().map((run, index) => {
        const cost = Number(run.wholesale.amount);
        return { id: run.id, job_id: run.id, account_id: run.user_id, customer: run.user_id === accountOf("website") ? (CUSTOMERS[index % CUSTOMERS.length] ?? null) : null, app: run.app, created_at: run.created_at, cost_usd: cost, failed_usd: run.status === "failed_after_payment" ? cost : 0, check_at: null };
      }),
    ),
  );

/** The sample instance's shared keys. One list for the process, so a key made on a page is one the API takes. */
export const mockSharedKeys = (): ApiKeys =>
  shared("shared-keys", () => {
    const runs = mockSharedKeyRuns();
    const record = ({ name, label, prefix, createdAt, madeBy }: (typeof SEED)[number]): ApiKeyRecord => ({
      id: `key_${name}`,
      userId: accountOf(name),
      workspaceId: null,
      label,
      prefix,
      tokenHash: `sample-${name}`,
      createdAt,
      lastUsedAt: runs.find((run) => run.user_id === accountOf(name))?.created_at ?? null,
      revokedAt: null,
      revokedBy: null,
      heldAt: null,
      madeBy,
      limitCredits: null,
      dailyLimitCredits: null,
      expiresAt: null,
      models: null,
      previousHash: null,
      previousUntil: null,
      firstCall: null,
      replacedAt: null,
    });
    return createApiKeys({ store: memoryApiKeyStore(SEED.map(record)), hash: (token) => token });
  });

/** Where the sample shared keys' apps are told. Nothing is ever sent: a test says it arrived. */
export const mockKeyNotices = (): KeyNotices => createKeyNotices({ store: shared("key-notices", memoryKeyNoticeStore), send: async () => ({ sent: true }) });
