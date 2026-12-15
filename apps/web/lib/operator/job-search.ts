import type { EngineJob } from "@livepeer/api-client";

/** An app's id as the console writes it: "livepeer/text-to-video" is "text to video". */
const spoken = (app: string) => app.replace(/[_-]+/g, " ");

/** Whether a job answers a search: who asked for it, what ran, or an id, ignoring case. */
export function matchesJob(job: Pick<EngineJob, "id" | "app" | "actor_id">, search: string, name?: string): boolean {
  const needle = search.trim().toLowerCase();
  return !needle || [job.id, job.actor_id, name ?? "", job.app, spoken(job.app)].some((value) => value.toLowerCase().includes(needle));
}
