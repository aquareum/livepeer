import "server-only";

import { ACCOUNT_COSTS_MAX, costsByAccount, lastDays, wasCancelled, type OperatorClient } from "@livepeer/api-client";
import { makes } from "@livepeer/api-client/makes";
import type { Week, WeekJob } from "@livepeer/console";
import { label } from "@livepeer/console/format";

import { actorNames } from "../operator/names";

/** The most jobs the engine lists. */
const WINDOW = 500;

/** The last seven days as the chat draws them, today's last. Everything in it is on the Jobs and Costs pages. */
export async function consoleWeek(client: OperatorClient, zone: string, now = new Date()): Promise<Week> {
  const mornings = lastDays(zone, 8, new Date(now.getTime() + 86_400_000)).slice(0, 8).map((day) => day.getTime());
  const from = mornings[0] ?? 0;
  const [{ data: jobs }, { data: actors }] = await Promise.all([client.listJobs(WINDOW), client.listActors()]);
  const names = await actorNames(client, actors);
  const recent = jobs.filter((job) => Date.parse(job.created_at) >= from);
  const ids = [...new Set(recent.map((job) => job.actor_id))].slice(0, ACCOUNT_COSTS_MAX);
  // Without the costs nobody is said to have spent the most, and the rest is still drawn.
  const costs = ids.length === 0 ? null : await client.getAccountCosts(ids, (now.getTime() - from) / 86_400_000).then(({ data }) => data, () => null);
  const top = costs ? costsByAccount(ids.map((id) => ({ id, name: names[id] ?? id })), costs, null)[0] : undefined;
  return {
    days: mornings,
    top: top && top.spent > 0 ? top.name : null,
    jobs: recent
      .map((job): WeekJob => ({
        id: job.id,
        at: Date.parse(job.created_at),
        makes: makes(job.app),
        state: wasCancelled(job) ? "cancelled" : job.state === "queued" ? "waiting" : job.state === "uncertain" ? "failed" : job.state,
        model: label(job.app),
        who: names[job.actor_id] ?? job.actor_id,
      }))
      .sort((a, b) => a.at - b.at),
  };
}
