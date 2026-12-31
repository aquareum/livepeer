import { JOB_COSTS_MAX, csvRows, csvStart, isSharedAccount, jobPages, ranMs, wasCancelled, type CsvColumn, type EngineJob, type EngineJobCost, type OperatorClient, type OwnJob } from "@livepeer/api-client";
import type { JobsFilter } from "@livepeer/console";
import { label } from "@livepeer/console/format";

import { timeCell } from "../spreadsheet";
import { narrowJobs } from "./job-filter";

const STATUS: Record<OwnJob["state"], string> = { queued: "Waiting", running: "Running", succeeded: "Succeeded", failed: "Failed", uncertain: "Uncertain", cancelled: "Cancelled" };

const seconds = (ms: number | null): number | null => (ms === null ? null : ms / 1000);

/** What a job cost, and how far to trust it: a figure that is missing says why. */
interface Cost {
  usd: number | null;
  eth: string | null;
  note: "Final" | "Not final yet" | "Not known";
}

function costOf(job: EngineJob, cost: EngineJobCost | null): Cost {
  if (job.state === "queued" || job.state === "running") return { usd: null, eth: null, note: "Not final yet" };
  if (job.attempts.length === 0 || cost?.status === "none") return { usd: 0, eth: "0", note: "Final" };
  if (!cost) return { usd: null, eth: null, note: "Not known" };
  if (cost.status === "pending") return { usd: null, eth: null, note: "Not final yet" };
  return { usd: cost.fees.fee_usd === null ? null : Number(cost.fees.fee_usd), eth: cost.fees.fee_eth, note: "Final" };
}

interface JobRow {
  job: EngineJob;
  cost: Cost;
  /** The id a shared key's app gave for whoever it was for. */
  customer: string | undefined;
}

/** The columns of everyone's jobs. One more is one more line here. */
const columns = ({ zone, selling, names }: { zone: string; selling: boolean; names: Readonly<Record<string, string>> }): CsvColumn<JobRow>[] => [
  { header: `Asked for (${zone})`, cell: ({ job }) => timeCell(job.created_at, zone) },
  { header: `Ended (${zone})`, cell: ({ job }) => timeCell(job.completed_at, zone) },
  { header: "Model", cell: ({ job }) => label(job.app) },
  { header: "Who", cell: ({ job }) => names[job.actor_id] ?? job.actor_id },
  { header: "Customer", cell: ({ customer }) => customer ?? null },
  { header: "Status", cell: ({ job }) => STATUS[wasCancelled(job) ? "cancelled" : job.state] },
  { header: "Ran (seconds)", cell: ({ job }) => seconds(ranMs(job)) },
  { header: selling ? "Network cost (USD)" : "Cost (USD)", cell: ({ cost }) => cost.usd },
  { header: selling ? "Network cost (ETH)" : "Cost (ETH)", cell: ({ cost }) => cost.eth },
  { header: "Cost is", cell: ({ cost }) => cost.note },
  { header: "Model ID", cell: ({ job }) => job.app },
  { header: "Account ID", cell: ({ job }) => job.actor_id },
  { header: "Job ID", cell: ({ job }) => job.id },
];

/** Every job a choice leaves, as a spreadsheet, however far back they go. The page itself looks through only the newest. */
export async function* jobSheet(client: Pick<OperatorClient, "listJobs" | "listJobCosts" | "listJobCustomers">, filter: JobsFilter, times: { from?: string; until?: string }, how: Parameters<typeof columns>[0]): AsyncGenerator<string> {
  const sheet = columns(how);
  yield csvStart(sheet);
  for await (const page of jobPages(async (limit, before) => (await client.listJobs(limit, before)).data, times)) {
    const shared = page.filter(({ actor_id: id }) => isSharedAccount(id)).map(({ id }) => id);
    const customers = shared.length > 0 ? (await client.listJobCustomers(shared)).data : {};
    const matching = narrowJobs(page, filter, times, how.names, customers);
    for (let at = 0; at < matching.length; at += JOB_COSTS_MAX) {
      const some = matching.slice(at, at + JOB_COSTS_MAX);
      const ran = some.filter((job) => job.attempts.length > 0 && job.state !== "queued" && job.state !== "running").map((job) => job.id);
      const costs = ran.length > 0 ? (await client.listJobCosts(ran)).data : {};
      yield csvRows(sheet, some.map((job) => ({ job, cost: costOf(job, costs[job.id] ?? null), customer: customers[job.id] })));
    }
  }
}

const ownColumns = (zone: string): CsvColumn<OwnJob>[] => [
  { header: `Asked for (${zone})`, cell: (job) => timeCell(job.created_at, zone) },
  { header: `Ended (${zone})`, cell: (job) => timeCell(job.completed_at, zone) },
  { header: "Model", cell: (job) => label(job.app) },
  { header: "Status", cell: (job) => STATUS[job.state] },
  { header: "Ran (seconds)", cell: (job) => (job.started_at && job.completed_at ? seconds(Math.max(0, Date.parse(job.completed_at) - Date.parse(job.started_at))) : null) },
  { header: "Cost (USD)", cell: (job) => (job.cost_usd === null ? null : Number(job.cost_usd)) },
  // A person's own jobs don't say whether a missing cost is late or couldn't be read.
  { header: "Cost is", cell: (job) => (job.cost_usd === null ? "Not final yet" : "Final") },
  { header: "Model ID", cell: (job) => job.app },
  { header: "Job ID", cell: (job) => job.id },
];

/** Every job of the person's own, as a spreadsheet. `most` is how many are listed at once. */
export async function* ownJobSheet(list: (limit: number, before?: string) => Promise<OwnJob[]>, zone: string, most: number): AsyncGenerator<string> {
  const sheet = ownColumns(zone);
  yield csvStart(sheet);
  for await (const page of jobPages(list, {}, most)) yield csvRows(sheet, page);
}
