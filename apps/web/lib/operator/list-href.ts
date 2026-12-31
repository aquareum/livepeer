import type { ActivityFilter, JobsFilter, TimeChosen } from "@livepeer/console";

/** As in `ADMIN_PATHS`, which the browser can't be given: the config it reads comes with it. */
const ACTIVITY = "/console/activity";
const JOBS = "/console/jobs";

type Choices = ReadonlyArray<readonly [name: string, values: ReadonlyArray<string | null>]>;

/** A list's address with what is chosen in it, and how many are shown when that is more than at first, so that it can be kept, shared and come back to. */
function hrefOf(page: string, choices: Choices): string {
  const search = new URLSearchParams(choices.flatMap(([name, values]) => values.filter((value) => value !== null && value !== "").map((value) => [name, value as string]))).toString();
  return search ? `${page}?${search}` : page;
}

const timeIn = (when: TimeChosen): Choices => (typeof when === "string" ? [["when", when === "any" ? [] : [when]]] : [["from", [when.from]], ["to", [when.to]]]);

export const activityHref = ({ kinds, people, when }: ActivityFilter, show: number | null = null): string => hrefOf(ACTIVITY, [["kind", kinds], ["person", people], ...timeIn(when), ["show", [show === null ? null : String(show)]]]);

export const jobsHref = ({ statuses, people, models, when, search }: JobsFilter, show: number | null = null): string =>
  hrefOf(JOBS, [["q", [search]], ["status", statuses], ["person", people], ["model", models], ...timeIn(when), ["show", [show === null ? null : String(show)]]]);

/** The jobs a choice leaves, as a spreadsheet. */
export const jobsDownloadHref = (filter: JobsFilter): string => jobsHref(filter).replace(JOBS, `${JOBS}/download`);

/** The jobs a shared key ran for one of its app's customers. In quotes, so that "team-1" doesn't find "team-10" too. */
export const customerJobsHref = (account: string, customer: string): string => hrefOf(JOBS, [["q", [`"${customer}"`]], ["person", [account]]]);

/** One job, opened in the list. */
export const jobHref = (id: string): string => hrefOf(JOBS, [["q", [id]]]);
