import type { ActivityFilter } from "@livepeer/console";

/** As in `ADMIN_PATHS`, which the browser can't be given: the config it reads comes with it. */
const ACTIVITY = "/console/activity";

/** Where the record is shown narrowed like this, so it can be kept, shared and come back to. */
export function activityHref({ kinds, people, when }: ActivityFilter, before: string | null = null): string {
  const search = new URLSearchParams([
    ...kinds.map((kind) => ["kind", kind]),
    ...people.map((person) => ["person", person]),
    ...(typeof when === "string" ? (when === "any" ? [] : [["when", when]]) : [...(when.from ? [["from", when.from]] : []), ...(when.to ? [["to", when.to]] : [])]),
    ...(before ? [["before", before]] : []),
  ]).toString();
  return search ? `${ACTIVITY}?${search}` : ACTIVITY;
}
