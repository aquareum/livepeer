import type { ActivityFilter, ActivityKind } from "@livepeer/console";

import { ACTIVITY_KINDS_READ } from "./activity-words";
import { allOf, oneOf, whenOf, type ListSearch } from "./list-filter";

const KINDS: ReadonlySet<string> = new Set(ACTIVITY_KINDS_READ);

export function readActivitySearch(search: ListSearch): ActivityFilter & { before: string | null } {
  return {
    kinds: allOf(search.kind).filter((kind): kind is ActivityKind => KINDS.has(kind)),
    people: allOf(search.person),
    when: whenOf(search),
    before: oneOf(search.before),
  };
}
