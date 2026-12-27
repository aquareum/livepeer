import type { TimeChosen } from "./time-menu";

/** The ways a job can stand, as the menu lists them and the address says them. */
export const JOB_STATUSES = ["queued", "running", "failed", "uncertain", "succeeded"] as const;
export type JobStatusChosen = (typeof JOB_STATUSES)[number];

export interface JobsFilter {
  statuses: ReadonlyArray<JobStatusChosen>;
  /** Accounts, by actor id: people, customers, workspaces and shared keys. */
  people: ReadonlyArray<string>;
  /** The names the API calls models by. */
  models: ReadonlyArray<string>;
  when: TimeChosen;
  /** What the list is searched for, or empty. */
  search: string;
}

export const ALL_JOBS: JobsFilter = { statuses: [], people: [], models: [], when: "any", search: "" };

export const jobsNarrowed = ({ statuses, people, models, when, search }: JobsFilter): boolean => statuses.length > 0 || people.length > 0 || models.length > 0 || when !== "any" || search !== "";
