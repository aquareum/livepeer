import "server-only";

import { devices } from "../devices";
import { env } from "../env";
import { customerCostRound } from "../customer-jobs";
import { workspaceCostRound } from "../workspace-store";
import { generationRound } from "../generations/round";
import { instance } from "../instance";
import { keyNoticeRound } from "../key-notices/round";
import { media } from "../media";
import { reportDesk } from "../moderation";
import { waitingReports } from "../moderation/filing";
import { buildReaderClient } from "../operator/client";
import { countArrival } from "../operator/clearinghouse";
import { noteFunding } from "../operator/funding-readings";
import { readStanding } from "../operator/funding";
import { mobileConsoleEnabled, operatorDevices } from "../operator-devices";
import { operators } from "../operators";
import { FAILURES_WINDOW, failedInLastHour } from "../public-api/operations";
import type { Observation } from "./decide";
import { alertEmails, alerts, alertWebhooks } from "./index";
import { serviceAlerts } from "./service-alerts";

/** How often recent jobs are read for failures, and what is left to pay the network with. */
export const JOBS_EVERY_MS = 5 * 60_000;
/** An engine that hasn't answered in this long counts as not ready. */
const ANSWER_MS = 10_000;
/** With no round in this long, nothing is running the checks. */
export const ROUND_OVERDUE_MS = 5 * 60_000;
/** How long a server that runs the rounds itself is given to run its first. */
const STARTING_MS = 90_000;

const answered = <T>(work: Promise<T>): Promise<T> => Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("no answer")), ANSWER_MS).unref())]);

/**
 * One round of the instance's own housekeeping and checks, for whoever is listening. Anything may ask for
 * it: the timer of a server that stays running, a scheduler calling `/api/cron/alerts`, or both, on one
 * server or several. A round is started at most once in a little under a minute whoever asks, and it keeps
 * nothing in memory, so it runs the same in a function that has just started. It reads the engine with the
 * reader token only, through the same client functions the console's pages use, and takes nothing from a
 * request. Answers with whether this call was the one that ran.
 */
export async function runAlertRound(): Promise<boolean> {
  const now = Date.now();
  const service = alerts();
  const round = await service.claimRound();
  if (!round) return false;

  // What has lapsed goes here, so nothing waits for the next sign-in to be tidied.
  await Promise.all([devices().sweep(), operatorDevices().sweep(), operators().sweep()]);
  // Uploads that were asked for and never finished. Storage not answering must not stop the checks.
  await media().sweep().catch(() => 0);
  // What people asked for, followed and collected with nobody watching. Beside the checks, so neither holds up the other.
  const generations = generationRound().catch((cause: unknown) => console.error(`[generations] the round failed: ${cause instanceof Error ? cause.message : "unknown error"}`));

  // What the jobs shared keys ran have cost, for their apps' customers.
  const costed = Promise.all([customerCostRound(), workspaceCostRound()]).catch((cause: unknown) => console.error(`[customer-costs] the round failed: ${cause instanceof Error ? cause.message : "unknown error"}`));

  // Calls a destination didn't take before. Beside the checks as well: a receiver may be slow to answer.
  const retried = alertWebhooks().retry().catch((cause: unknown) => console.error(`[alerts] trying a destination again failed: ${cause instanceof Error ? cause.message : "unknown error"}`));

  // Apps waiting to hear that something has ended. A server that stays running does this every few seconds itself.
  const told = env("CRON_SECRET") ? keyNoticeRound().catch((cause: unknown) => console.error(`[key-notices] the round failed: ${cause instanceof Error ? cause.message : "unknown error"}`)) : null;

  try {
    await check(service, round, now);
  } finally {
    await Promise.all([generations, costed, retried, told]);
  }
  return true;
}

/**
 * What the people who run the instance are told of, and what the console's Alerts page keeps. With nobody to tell, the
 * page still says what went wrong overnight, so the engine is read all the same, as often as recent jobs are.
 */
async function check(service: ReturnType<typeof alerts>, round: { jobsReadAt: number | null }, now: number): Promise<void> {
  const listening = ((await mobileConsoleEnabled()) && (await operatorDevices().anyAlerts())) || (await alertEmails().anyone()) || (await alertWebhooks().anyone());
  const jobsDue = round.jobsReadAt === null || now - round.jobsReadAt >= JOBS_EVERY_MS;
  if (!listening && !jobsDue) return;
  const tell = async (observation: Observation) => {
    if (listening) await service.observe(observation);
  };
  const client = await buildReaderClient();

  // An engine that can't be reached is not ready, whatever the reason.
  const health = await answered(client.getEngineHealth()).then((answer) => answer.data, () => null);
  await tell({ type: "engine", ready: health?.ready ?? false });
  // An engine that didn't answer says nothing of its queue, so nothing is concluded from that.
  if (health) await tell({ type: "queue", oldest: health.oldest_queued_s ?? null });

  if (jobsDue) {
    // Money that came in, dated for the month's statement. Before any ETH is counted, so that the record begins with what every fund had.
    await answered(client.provider.budgets.listGrants()).then((grants) => noteFunding(grants), () => undefined);
    // ETH that came with nobody looking. Before the funds are read, and tried again the next time.
    await countArrival();
  }
  const [jobs, funds] = jobsDue
    ? await Promise.all([
        answered(client.listJobs(FAILURES_WINDOW)).then((list) => list.data, () => null),
        answered(readStanding(client)).catch(() => null),
      ])
    : [null, null];
  if (jobs) {
    await service.jobsRead();
    await tell({ type: "jobs", failed: failedInLastHour(jobs, now) });
  }
  if (funds?.sure) await tell({ type: "funds", state: funds.standing.state, fundedUsd: funds.standing.funded_usd });

  const waiting = await waitingReports(reportDesk(), await instance());
  // Beside what is sent: a page that can't be kept up to date must not stop anyone being told.
  await serviceAlerts()
    .note({ health, jobs, funds: funds?.sure ? funds.standing : null, waiting })
    .catch((cause: unknown) => console.error(`[alerts] keeping what is wrong failed: ${cause instanceof Error ? cause.message : "unknown error"}`));
  await tell({ type: "reports", waiting });
  if (listening) await service.endings();
}

/** Where the checks stand, for the System page, `doctor` and the health check. */
export type RoundStatus = "off" | "running" | "starting" | "overdue";

/**
 * Whether anything is running the rounds. They matter only while the console is offered on phones, or a mail server
 * or a webhook is connected. Five minutes without one means no timer is running and no scheduler is calling. A server that runs them itself
 * and has only just started is given a moment for its first; where a scheduler runs them (CRON_SECRET is
 * set) there is no such moment, since how long this process has been up says nothing about the scheduler.
 */
export async function roundStatus(now: number = Date.now()): Promise<{ status: RoundStatus; lastAt: number | null }> {
  if (!(await mobileConsoleEnabled()) && !alertEmails().on() && !(await alertWebhooks().on())) return { status: "off", lastAt: null };
  const lastAt = await alerts().lastRoundAt();
  if (lastAt !== null && now - lastAt < ROUND_OVERDUE_MS) return { status: "running", lastAt };
  return { status: !env("CRON_SECRET") && process.uptime() * 1000 < STARTING_MS ? "starting" : "overdue", lastAt };
}
