import type { EngineJob } from "@livepeer/api-client";
import type { JobStatusChosen, JobsFilter } from "@livepeer/console";

import { allOf, oneOf, whenOf, type ListSearch } from "./list-filter";

const STATUSES: ReadonlySet<string> = new Set(Object.keys({ queued: true, running: true, failed: true, uncertain: true, succeeded: true } satisfies Record<JobStatusChosen, true>));
/** The most of a search that is looked for. */
const SEARCH_MAX = 100;

export function readJobsSearch(search: ListSearch): JobsFilter & { before: string | null } {
  return {
    statuses: allOf(search.status).filter((status): status is JobStatusChosen => STATUSES.has(status)),
    people: allOf(search.person),
    models: allOf(search.model),
    when: whenOf(search),
    search: oneOf(search.q)?.trim().slice(0, SEARCH_MAX) ?? "",
    before: oneOf(search.before),
  };
}

type Asked = Pick<EngineJob, "id" | "app" | "actor_id">;

/** An app's id as the console writes it: "livepeer/text-to-video" is "text to video". */
const spoken = (app: string) => app.replace(/[_-]+/g, " ");

/** Whether a job answers a search: who asked for it, what ran, or an id, ignoring case. */
export function matchesJob(job: Asked, search: string, name?: string): boolean {
  const needle = search.trim().toLowerCase();
  return !needle || [job.id, job.actor_id, name ?? "", job.app, spoken(job.app)].some((value) => value.toLowerCase().includes(needle));
}

/** One nobody can say the end of didn't do what it was asked, so it is among the failed too, as Home counts them. */
const standsAs = (state: EngineJob["state"], status: JobStatusChosen) => state === status || (status === "failed" && state === "uncertain");

/** The jobs a choice leaves, in the order they came. */
export function narrowJobs<T extends Asked & Pick<EngineJob, "state" | "created_at">>(jobs: ReadonlyArray<T>, { statuses, people, models, search }: JobsFilter, { from, until }: { from?: string; until?: string }, names: Readonly<Record<string, string>>): T[] {
  const [first, end] = [from ? Date.parse(from) : -Infinity, until ? Date.parse(until) : Infinity];
  return jobs.filter((job) => {
    const at = Date.parse(job.created_at);
    return (
      (statuses.length === 0 || statuses.some((status) => standsAs(job.state, status))) &&
      (people.length === 0 || people.includes(job.actor_id)) &&
      (models.length === 0 || models.includes(job.app)) &&
      at >= first && at < end && matchesJob(job, search, names[job.actor_id])
    );
  });
}

/** One page of a list, from after the job it was left at, and whether there are older ones. A job no longer in the list starts it again. */
export function jobsPage<T extends { id: string }>(jobs: ReadonlyArray<T>, before: string | null, size: number): { page: T[]; older: string | null } {
  const start = before === null ? 0 : jobs.findIndex(({ id }) => id === before) + 1;
  const page = jobs.slice(start, start + size);
  return { page, older: jobs.length > start + size ? (page.at(-1)?.id ?? null) : null };
}
