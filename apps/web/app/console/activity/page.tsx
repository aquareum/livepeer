import { ActivityView } from "@livepeer/console";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { operatorApi } from "@/lib/operator/client";
import { namesOf } from "@/lib/operator/users";
import { operatorAudit } from "@/lib/operator-devices";
import { teamAgents } from "@/lib/team-agents";

export const metadata: Metadata = { title: "Activity" };

const SHOWN = 50;

/** The changes made to a person, whose target is an account that sign-in can put a name to. */
const TO_A_PERSON: ReadonlySet<string> = new Set([
  "setUserStatus", "assignPlan", "topUpUser",
  "operator_set_user_status", "operator_assign_plan", "operator_top_up_user", "operator_add_operator", "operator_set_operator_role", "operator_remove_operator",
]);

const one = (value: string | string[] | undefined): string | null => (typeof value === "string" && value !== "" ? value : null);

function hrefOf(person: string | null, before: string | null = null): string {
  const search = new URLSearchParams({ ...(person ? { person } : {}), ...(before ? { before } : {}) }).toString();
  return search ? `${ADMIN_PATHS.activity}?${search}` : ADMIN_PATHS.activity;
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ person?: string | string[]; before?: string | string[] }> }) {
  const client = await operatorApi();
  const asked = await searchParams;
  const [person, before] = [one(asked.person), one(asked.before)];
  // One more than is shown says whether there are older ones.
  const [read, people] = await Promise.all([operatorAudit().list(SHOWN + 1, { only: "changes", ...(person ? { userId: person } : {}), ...(before ? { before } : {}) }), operatorAudit().changers()]);
  const entries = read.slice(0, SHOWN);
  const last = read.length > SHOWN ? entries.at(-1) : undefined;
  // Whoever has made a change is named by the record. The rest are asked for, and an id is shown where nobody says.
  const known = new Map(people.map(({ id, name }) => [id, name]));
  const unnamed = entries.flatMap(({ operation, target }) => (operation && target && TO_A_PERSON.has(operation) && !known.has(target) ? [target] : []));
  const names = Object.fromEntries([...known, ...(await teamAgents().list()).map(({ id, name }) => [id, name] as const), ...(await namesOf(client, unnamed).catch(() => new Map<string, string>()))]);
  return <ActivityView entries={entries} people={people} person={person} names={names} older={last ? hrefOf(person, last.id) : null} newest={before ? hrefOf(person) : null} hrefOf={(id) => hrefOf(id)} Link={ConsoleLink} />;
}
