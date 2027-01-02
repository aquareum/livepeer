import { isMadeWorkspace, isSharedAccount, spendStanding, type Grant } from "@livepeer/api-client";
import { adminOpenToAll } from "@livepeer/config";
import { closedRunsHere, HomeView, rangeOf, RUNS_HERE_COOKIE, TeammateHomeView } from "@livepeer/console";
import type { Metadata } from "next";
import { cookies } from "next/headers";

import { ConsoleLink } from "@/components/console";
import { ConsoleHomeMoney } from "@/components/home-money";
import { ReaderZone } from "@/components/reader-zone";
import { ACCOUNT_PATH, ADMIN_PATHS, COSTS_BY_CUSTOMER } from "@/lib/admin-paths";
import { api } from "@/lib/api";
import { onePersons } from "@/lib/auth/desktop";
import { builderAccess, newAccounts } from "@/lib/builder-keys";
import { HOME_RANGE } from "@/lib/home-range";
import { instance } from "@/lib/instance";
import { backed, mockOnly, ownClearinghouse, payingWallet } from "@/lib/operator/clearinghouse";
import { buildReaderClient, operatorApi } from "@/lib/operator/client";
import { setupSteps, todayOf } from "@/lib/operator/home";
import { cardSales } from "@/lib/sales";
import { keptMoney } from "@/lib/operator/money";
import { actorNames } from "@/lib/operator/names";
import { knowsSales } from "@/lib/operator/sales";
import { adminViewer } from "@/lib/operator/standing";
import { teamAccounts } from "@/lib/workspaces";
import { runsHere } from "@/lib/origin";
import { previewAvailable } from "@/lib/preview";
import { readerZone } from "@/lib/reader-zone";
import { REPOSITORY } from "@/lib/setup-guide";

// Home is the admin's own page, so the admin's title template, which is for the pages under it, doesn't reach it.
export const generateMetadata = async (): Promise<Metadata> => ({ title: { absolute: `Home · ${(await instance()).name} Console` } });

export default async function HomePage({ searchParams }: { searchParams: Promise<{ start?: string | string[]; range?: string | string[] }> }) {
  if (!(await adminViewer()).role) return <TeammateHome />;
  const client = await operatorApi();
  const config = await instance();
  const selling = knowsSales(config, client.provider);
  const range = rangeOf((await searchParams).range) ?? HOME_RANGE;
  // A month is a read of the engine for each day of it, so it starts now and the rest of the page doesn't wait.
  const money = readerZone().then((zone) => keptMoney(range, zone)).catch(() => null);
  const [stats, health, jobs, actors, grants, own, wallet, zone] = await Promise.all([
    client.getOverview(),
    client.getEngineHealth(),
    client.listJobs(8),
    client.listActors(),
    client.provider.budgets.listGrants().catch((): Grant[] | null => null),
    ownClearinghouse(),
    payingWallet(),
    readerZone(),
  ]);
  const team = adminOpenToAll(config) ? null : await teamAccounts();
  // Where customers sign in they are whoever isn't on the team, shared keys aside; elsewhere, those a backend made.
  const made = client.provider.features.customers ? await client.provider.customers.list() : [];
  const customers = team ? actors.data.filter((actor) => !team.includes(actor.actor_id) && !isSharedAccount(actor.actor_id) && !isMadeWorkspace(actor.actor_id)).length : made.length;
  const sold = selling ? customers > 0 : null;
  // Sample data has always been in use. Until something pays for jobs none of it is this instance's, so none of it is
  // shown; and a local server can be asked for the same, to see Home as a new instance has it.
  const asNew = own.unpaid || (previewAvailable() && (await searchParams).start === "1");
  const steps = setupSteps({
    config: asNew && config.auth ? { ...config, auth: { ...config.auth, signUp: "invite" } } : config,
    health: health.data,
    grants: asNew ? [] : grants,
    ranAnything: !asNew && jobs.data.length > 0,
    customers: sold && !asNew,
    takesCards: cardSales(config) !== null,
    newPeople: onePersons() ? null : asNew ? false : (await builderAccess()) ? (await newAccounts()) !== null : null,
    clearinghouse: own.unpaid ? { begun: own.setup !== null } : null,
  });
  const nothing = { active_users: 0, jobs_today: 0, jobs_failed_today: 0, revenue_usd: 0, wholesale_usd: 0, margin_usd: 0, pending_usd: 0 };
  const shown = asNew ? { ...stats.data, ...nothing, series: stats.data.series.map(({ day }) => ({ day, revenue_usd: 0, wholesale_usd: 0 })) } : stats.data;
  // What is made on sample data is gone once it stops, so there is nothing to move.
  // The desktop app's own instance is moved another way, which there are no steps for yet.
  const here = !onePersons() && (!mockOnly() || previewAvailable()) && !closedRunsHere((await cookies()).get(RUNS_HERE_COOKIE)?.value) && (await runsHere());
  return (
    <>
      <ReaderZone counted={zone} />
      <HomeView
        stats={shown}
        chart={<ConsoleHomeMoney first={money} firstRange={range} selling={selling} />}
        health={own.sample ? null : asNew ? { ...health.data, running_jobs: 0, queued_jobs: 0, oldest_queued_s: null } : health.data}
        recent={asNew ? [] : jobs.data}
        names={await actorNames(client, actors.data)}
        customers={selling && !asNew ? customers : null}
        standing={asNew ? spendStanding([]) : grants && backed(spendStanding(grants, { perDay: stats.data.series.map((day) => day.wholesale_usd), lowUsd: config.payments?.lowBalanceUsd, walletUsd: wallet?.usd }), own)}
        steps={steps}
        selling={selling}
        runsHere={here ? { name: config.name, repository: REPOSITORY } : null}
        links={{
          funding: ADMIN_PATHS.funding,
          usage: ADMIN_PATHS.costs,
          jobs: ADMIN_PATHS.jobs,
          system: ADMIN_PATHS.system,
          failed: `${ADMIN_PATHS.jobs}?status=failed`,
          // The count takes in both who is on the team and who the owner's product serves, each a view of Costs.
          people: selling ? ADMIN_PATHS.customers : made.length > 0 ? COSTS_BY_CUSTOMER : `${ADMIN_PATHS.costs}?by=team`,
        }}
        Link={ConsoleLink}
        sources={[
          { name: "getEngineHealth", source: health.source },
          { name: "listJobs", source: jobs.source },
          { name: selling ? "getOverview (revenue)" : "getOverview", source: stats.source },
          { name: "getMoneySeries", source: stats.source },
          { name: "budgets.listGrants", source: client.provider.id === "mock" ? "mock" : "live" },
        ]}
      />
    </>
  );
}

/** Nothing about the instance's money reaches this page: it reads only what is the person's own, and whether the engine is up. */
async function TeammateHome() {
  const client = await api();
  const [balance, jobs, health] = await Promise.all([client.getCreditBalance(), client.listJobs(100), buildReaderClient().then((reader) => reader.getEngineHealth()).catch(() => null)]);
  const today = todayOf(jobs.data);
  return (
    <TeammateHomeView
      left={balance.data.allowance.available}
      granted={balance.data.allowance.granted}
      spentToday={today.spent}
      jobsToday={today.jobs}
      failedToday={today.failed}
      recent={jobs.data.slice(0, 8)}
      working={health?.data.ready ?? false}
      links={{ budget: `${ACCOUNT_PATH}/plan`, usage: ADMIN_PATHS.costs, jobs: ADMIN_PATHS.jobs, start: ADMIN_PATHS.api }}
      Link={ConsoleLink}
      sources={[{ name: "getCreditBalance", source: balance.source }, { name: "listJobs", source: jobs.source }]}
    />
  );
}
