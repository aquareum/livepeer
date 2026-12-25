import "server-only";

import { operatorCan } from "@livepeer/api-client";
import type { ReportQueue } from "@livepeer/console";

import { moderation, resultReports } from "../moderation";
import { operatorApi, requireOperator } from "./client";
import { namesOf } from "./users";

/**
 * The Reports queue as the console shows it. Whoever made a kept character is named from sign-in as the page
 * is drawn, for an operator only: the instance keeps their id and never their name. A person
 * who reported a result is never named; the owner of an API key an app reported one with is. What was made is
 * opened only for a role that decides reports.
 */
export async function reportsForConsole(): Promise<ReportQueue> {
  const { role } = await requireOperator();
  const client = await operatorApi();
  const [characters, results] = await Promise.all([
    moderation().reportsWithMakers((ids) => namesOf(client, ids)),
    resultReports().list(operatorCan(role, "resolve_report"), (ids) => namesOf(client, ids)),
  ]);
  return { characters, results };
}
