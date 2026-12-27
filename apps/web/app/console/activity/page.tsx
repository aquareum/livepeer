import type { Metadata } from "next";

import { ConsoleActivity } from "@/components/console";
import { readActivitySearch } from "@/lib/operator/activity-filter";
import { activityNames } from "@/lib/operator/activity-names";
import { operationsOf, storyOf } from "@/lib/operator/activity-words";
import { operatorApi } from "@/lib/operator/client";
import { LISTED, momentsOf, shownOf, type ListSearch } from "@/lib/operator/list-filter";
import { operatorAudit } from "@/lib/operator-devices";
import { readerZone } from "@/lib/reader-zone";
import { isTeamAgentId } from "@/lib/team-agents/ids";

export const metadata: Metadata = { title: "Activity" };

/** The most changes one page lists. Older ones are found by choosing a time. */
const MOST = 1000;

export default async function ActivityPage({ searchParams }: { searchParams: Promise<ListSearch> }) {
  const client = await operatorApi();
  const search = await searchParams;
  const filter = readActivitySearch(search);
  const shown = shownOf(search.show, MOST);
  const wanted = {
    only: "changes" as const,
    ...(filter.kinds.length > 0 ? { operations: operationsOf(filter.kinds) } : {}),
    ...(filter.people.length > 0 ? { userIds: filter.people } : {}),
    ...momentsOf(filter.when, await readerZone()),
  };
  // One more than is shown says whether there are older ones.
  const [read, people] = await Promise.all([operatorAudit().list(shown + 1, wanted), operatorAudit().changers()]);
  const entries = read.slice(0, shown);
  const older = read.length > shown;
  const names = await activityNames(client, entries, people);
  return (
    <ConsoleActivity
      stories={entries.map((entry) => storyOf(entry, names))}
      people={people.map(({ id, name }) => ({ id, name, agent: isTeamAgentId(id) }))}
      filter={filter}
      more={older && shown < MOST ? shown + LISTED : null}
      full={older && shown >= MOST}
    />
  );
}
