import type { Metadata } from "next";

import { ConsoleActivity } from "@/components/console";
import { activityHref } from "@/lib/operator/list-href";
import { readActivitySearch } from "@/lib/operator/activity-filter";
import { activityNames } from "@/lib/operator/activity-names";
import { operationsOf, storyOf } from "@/lib/operator/activity-words";
import { operatorApi } from "@/lib/operator/client";
import { momentsOf, type ListSearch } from "@/lib/operator/list-filter";
import { operatorAudit } from "@/lib/operator-devices";
import { readerZone } from "@/lib/reader-zone";
import { isTeamAgentId } from "@/lib/team-agents/ids";

export const metadata: Metadata = { title: "Activity" };

const SHOWN = 50;

export default async function ActivityPage({ searchParams }: { searchParams: Promise<ListSearch> }) {
  const client = await operatorApi();
  const { before, ...filter } = readActivitySearch(await searchParams);
  const wanted = {
    only: "changes" as const,
    ...(filter.kinds.length > 0 ? { operations: operationsOf(filter.kinds) } : {}),
    ...(filter.people.length > 0 ? { userIds: filter.people } : {}),
    ...momentsOf(filter.when, await readerZone()),
    ...(before ? { before } : {}),
  };
  // One more than is shown says whether there are older ones.
  const [read, people] = await Promise.all([operatorAudit().list(SHOWN + 1, wanted), operatorAudit().changers()]);
  const entries = read.slice(0, SHOWN);
  const last = read.length > SHOWN ? entries.at(-1) : undefined;
  const names = await activityNames(client, entries, people);
  return (
    <ConsoleActivity
      stories={entries.map((entry) => storyOf(entry, names))}
      people={people.map(({ id, name }) => ({ id, name, agent: isTeamAgentId(id) }))}
      filter={filter}
      older={last ? activityHref(filter, last.id) : null}
      newest={before ? activityHref(filter) : null}
    />
  );
}
