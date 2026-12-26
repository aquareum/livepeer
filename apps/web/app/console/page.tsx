import { isSharedAccount, spendStanding, type Grant } from "@livepeer/api-client";
import { adminOpenToAll } from "@livepeer/config";
import { HomeView, TeammateHomeView } from "@livepeer/console";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { ACCOUNT_PATH, ADMIN_PATHS, COSTS_BY_CUSTOMER } from "@/lib/admin-paths";
import { closeFindingAction } from "@/lib/operator/actions";
import { agentFindings } from "@/lib/team-agents/findings";
import { api } from "@/lib/api";
import { builderAccess, newAccounts } from "@/lib/builder-keys";
import { emailSetup } from "@/lib/email";
import { instance } from "@/lib/instance";
import { buildReaderClient, operatorApi } from "@/lib/operator/client";
import { setupSteps, todayOf } from "@/lib/operator/home";
import { actorNames } from "@/lib/operator/names";
import { knowsSales } from "@/lib/operator/sales";
import { adminViewer } from "@/lib/operator/standing";
import { teamKeys } from "@/lib/operator/team-keys";
import { operators } from "@/lib/operators";
import { previewAvailable } from "@/lib/preview";

// Home is the admin's own page, so the admin's title template, which is for the pages under it, doesn't reach it.
export const generateMetadata = async (): Promise<Metadata> => ({ title: { absolute: `Home · ${(await instance()).name} Console` } });

export default async function HomePage({ searchParams }: { searchParams: Promise<{ start?: string | string[] }> }) {
  if (!(await adminViewer()).role) return <TeammateHome />;
  const client = await operatorApi();
  const config = await instance();
  const selling = knowsSales(config, client.provider);
  const [stats, health, jobs, actors, keys, shared, grants, findings] = await Promise.all([
    client.getOverview(),
    client.getEngineHealth(),
    client.listJobs(8),
    client.listActors(),
    client.listPeopleApiKeys(),
    client.listSharedApiKeys(),
    client.provider.budgets.listGrants().catch((): Grant[] | null => null),
    agentFindings().list("open"),
  ]);
  // A customer's key is no sign that whoever runs the instance has made one.
  const team = adminOpenToAll(config) ? null : (await operators().operators()).map((operator) => operator.user_id);
  // Where customers sign in they are whoever isn't on the team, shared keys aside; elsewhere, those a backend made.
  const made = client.provider.features.customers ? await client.provider.customers.list() : [];
  const sold = !selling ? null : team ? actors.data.some((actor) => !team.includes(actor.actor_id) && !isSharedAccount(actor.actor_id)) : made.length > 0;
  // Sample data has always been in use, so a local server can be asked to show Home as a new instance has it.
  const asNew = previewAvailable() && (await searchParams).start === "1";
  const steps = setupSteps({ config: asNew && config.auth ? { ...config, auth: { ...config.auth, signUp: "invite" } } : config, health: health.data, grants: asNew ? [] : grants, keys: asNew ? [] : [...teamKeys(keys.data, team), ...(shared.data ?? [])], ranAnything: !asNew && jobs.data.length > 0, email: !asNew && emailSetup().state === "ready", customers: sold && !asNew, newPeople: asNew ? false : (await builderAccess()) ? (await newAccounts()) !== null : null });
  const nothing = { active_users: 0, jobs_today: 0, jobs_failed_today: 0, revenue_usd: 0, wholesale_usd: 0, margin_usd: 0, pending_usd: 0 };
  const shown = asNew ? { ...stats.data, ...nothing, series: stats.data.series.map(({ day }) => ({ day, revenue_usd: 0, wholesale_usd: 0 })) } : stats.data;
  return (
    <HomeView
      stats={shown}
      health={health.data}
      recent={asNew ? [] : jobs.data}
      names={await actorNames(client, actors.data)}
      standing={asNew ? spendStanding([]) : grants && spendStanding(grants, { perDay: stats.data.series.map((day) => day.wholesale_usd), lowUsd: config.payments?.lowBalanceUsd })}
      steps={steps}
      findings={asNew ? [] : findings}
      closeFinding={closeFindingAction}
      selling={selling}
      links={{
        funding: ADMIN_PATHS.funding,
        usage: ADMIN_PATHS.costs,
        jobs: ADMIN_PATHS.jobs,
        failed: `${ADMIN_PATHS.jobs}?status=failed`,
        // The count takes in both who is on the team and who the owner's product serves, each a view of Costs.
        people: selling ? ADMIN_PATHS.customers : made.length > 0 ? COSTS_BY_CUSTOMER : `${ADMIN_PATHS.costs}?by=team`,
      }}
      Link={ConsoleLink}
      sources={[
        { name: "getEngineHealth", source: health.source },
        { name: "listJobs", source: jobs.source },
        { name: selling ? "getOverview (revenue)" : "getOverview", source: stats.source },
        { name: "budgets.listGrants", source: client.provider.id === "mock" ? "mock" : "live" },
      ]}
    />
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
