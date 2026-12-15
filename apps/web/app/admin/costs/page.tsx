import { modeOf } from "@livepeer/config";
import { ConsolePage, CostsView, ScopeFilter, UsageView, scopeFrom } from "@livepeer/operator-console";
import { UsageSettings } from "@livepeer/user-app";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { api } from "@/lib/api";
import { instance } from "@/lib/instance";
import { operatorApi, pricing } from "@/lib/operator/client";
import { adminViewer, scopeFor } from "@/lib/operator/standing";
import { userRows } from "@/lib/operator/users";

export const metadata: Metadata = { title: "Costs" };

const DAYS = 30;

export default async function CostsPage({ searchParams }: { searchParams: Promise<{ whose?: string | string[] }> }) {
  const { role } = await adminViewer();
  const scope = scopeFor(scopeFrom((await searchParams).whose), role);
  const filter = role ? <ScopeFilter scope={scope} href={ADMIN_PATHS.costs} Link={ConsoleLink} /> : null;
  if (scope === "mine") {
    const usage = await (await api()).getUsage();
    return (
      <ConsolePage title="Costs" description="What you've run, and what it cost." actions={filter} sources={[{ name: "getUsage", source: usage.source }]}>
        <UsageSettings summary={usage.data.summary} entries={usage.data.entries} workspace={null} byMember={null} />
      </ConsolePage>
    );
  }
  const client = await operatorApi();
  // An instance that sells sets what jobs earned beside what they cost.
  if (modeOf(await instance()) === "merchant") {
    const summary = await client.getCostSummary(DAYS);
    const { default: base, perApp } = await pricing();
    return <CostsView summary={summary.data} days={DAYS} markup={{ default: base, perApp }} filter={filter} Link={ConsoleLink} sources={[{ name: "getCostSummary", source: summary.source }, { name: "retail (markup rule)", source: "mock" }]} />;
  }
  const [summary, { people, unlinked, sources }] = await Promise.all([client.getCostSummary(DAYS), userRows(client)]);
  return (
    <UsageView
      summary={summary.data}
      days={DAYS}
      people={[...people, ...unlinked].filter((row) => row.spent !== null).sort((a, b) => (b.spent ?? 0) - (a.spent ?? 0)).map(({ id, name, spent, remaining }) => ({ id, name, spent, remaining }))}
      filter={filter}
      sources={[{ name: "getCostSummary", source: summary.source }, ...sources]}
    />
  );
}
