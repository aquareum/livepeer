import { ACCOUNT_COSTS_MAX, costFigures, costsByAccount, costsByApp, type CostsMarkup, type OperatorClient } from "@livepeer/api-client";
import { adminOpenToAll, modeOf } from "@livepeer/config";
import { ConsolePage, CostsTable, CostsTableLoading, CostsView, ScopeFilter, label, scopeFrom, type CostsBy } from "@livepeer/operator-console";
import { UsageSettings } from "@livepeer/user-app";
import type { Metadata } from "next";
import { Suspense } from "react";

import { ConsoleLink } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { api } from "@/lib/api";
import { instance } from "@/lib/instance";
import { operatorApi, pricing } from "@/lib/operator/client";
import { costAccounts } from "@/lib/operator/cost-accounts";
import { actorNames } from "@/lib/operator/names";
import { adminViewer, scopeFor } from "@/lib/operator/standing";
import { namesOf } from "@/lib/operator/users";

export const metadata: Metadata = { title: "Costs" };

const DAYS = 30;

const jobsOf = (id: string) => `${ADMIN_PATHS.jobs}?whose=everyone&q=${encodeURIComponent(id)}`;

/** Costs by account. Each account is a read of its own, so the rest of the page doesn't wait for them. */
async function AccountCosts({ client, by, teamOnly, markup }: { client: OperatorClient; by: "customer" | "team"; teamOnly: boolean; markup: CostsMarkup | null }) {
  const [actors, customers] = await Promise.all([client.listActors(), client.provider.features.customers ? client.provider.customers.list() : []]);
  const accounts = costAccounts(by, actors.data, customers, teamOnly);
  const read = accounts.slice(0, ACCOUNT_COSTS_MAX).map(({ id }) => id);
  const [costs, known, signedIn] = await Promise.all([client.getAccountCosts(read, DAYS), actorNames(client, actors.data), namesOf(client, read)]);
  const unread = read.filter((id) => !costs.data[id]).length;
  const note = [
    accounts.length > read.length ? `These are the ${read.length} accounts used most recently, of ${accounts.length}.` : "",
    unread > 0 ? `The costs of ${unread} ${unread === 1 ? "account" : "accounts"} couldn't be read.` : "",
  ].filter(Boolean).join(" ");
  const rows = costsByAccount(read.map((id) => ({ id, name: signedIn.get(id) ?? known[id] ?? id })), costs.data, markup);
  return <CostsTable by={by} rows={rows} selling={markup !== null} jobsOf={jobsOf} note={note || undefined} Link={ConsoleLink} />;
}

export default async function CostsPage({ searchParams }: { searchParams: Promise<{ whose?: string | string[]; by?: string | string[] }> }) {
  const { whose, by: asked } = await searchParams;
  const { role } = await adminViewer();
  const scope = scopeFor(scopeFrom(whose), role);
  const filter = role ? <ScopeFilter scope={scope} href={ADMIN_PATHS.costs} Link={ConsoleLink} /> : null;
  if (scope === "mine") {
    const usage = await (await api()).getUsage();
    return (
      <ConsolePage title="Costs" description="What you've run, and what it cost." actions={filter} sources={[{ name: "getUsage", source: usage.source }]}>
        <UsageSettings summary={usage.data.summary} entries={usage.data.entries} workspace={null} byMember={null} />
      </ConsolePage>
    );
  }
  const [client, config] = await Promise.all([operatorApi(), instance()]);
  // Without sign-up here, whoever has an account is on the team, and a backend makes the customers.
  const teamOnly = adminOpenToAll(config);
  const offered: CostsBy[] = ["model", ...(!teamOnly || client.provider.features.customers ? ["customer" as const] : []), ...(teamOnly ? ["team" as const] : [])];
  const by = offered.find((view) => view === asked) ?? "model";
  const [summary, markup] = await Promise.all([client.getCostSummary(DAYS), modeOf(config) === "merchant" ? pricing() : null]);
  const everyone = `${ADMIN_PATHS.costs}?whose=everyone`;
  return (
    <CostsView
      summary={summary.data}
      totals={costFigures(summary.data.by_app, markup)}
      days={DAYS}
      by={by}
      views={offered.map((view) => ({ by: view, href: view === "model" ? everyone : `${everyone}&by=${view}` }))}
      filter={filter}
      Link={ConsoleLink}
      sources={[
        { name: "getCostSummary", source: summary.source },
        ...(by === "model" ? [] : [{ name: "getAccountCosts", source: summary.source }]),
        ...(markup ? [{ name: "retail (markup rule)", source: "mock" as const }] : []),
      ]}
    >
      {by === "model" ? (
        <CostsTable by={by} rows={costsByApp(summary.data, markup).map((row) => ({ ...row, name: label(row.id) }))} selling={markup !== null} jobsOf={jobsOf} Link={ConsoleLink} />
      ) : (
        <Suspense key={by} fallback={<CostsTableLoading by={by} />}>
          <AccountCosts client={client} by={by} teamOnly={teamOnly} markup={markup} />
        </Suspense>
      )}
    </CostsView>
  );
}
