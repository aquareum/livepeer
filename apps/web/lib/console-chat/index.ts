import "server-only";

import { operatorCan, type ApiClient, type Desk } from "@livepeer/api-client";

import { ADMIN_PATHS, adminPageAt } from "../admin-paths";
import { apiFor, workspaceOf } from "../api";
import { lateBuilderKey } from "../builder-keys";
import { buildReaderClient, requireOperator } from "../operator/client";
import { readerZone } from "../reader-zone";
import { answersKey } from "./budget";
import { offerChange } from "./changes";
import { consoleLookups } from "./lookups";

/** Where a change is made that the chat doesn't offer. */
const PLACES = [
  "Models: every model and its price.",
  "Compute: block a GPU operator.",
  "Jobs: every job, and why it failed.",
  "Customers and Team: invite people.",
  "Funding: add money.",
  "API: make or revoke keys.",
  "Settings: name, colours, sign-up.",
  "Alerts: what is wrong now. System: checks and versions.",
];

const NAMES: Partial<Record<keyof typeof ADMIN_PATHS, string>> = { jobs: "Jobs", costs: "Costs", models: "Models", compute: "Compute", system: "System", funding: "Funding" };

/**
 * The console's chat, for whoever is asking: the API client of the person signed in, whose own budget pays for what they
 * have made, with the lookups of someone who runs the instance. Refuses anyone who doesn't. The lookups, and
 * what finds a change to offer, hold the reader token whatever the person's role, so answering reads and changes nothing. A
 * change is made by `makeChatChangeAction`, once it is pressed.
 */
export async function consoleChat(from: string | null = null): Promise<ApiClient> {
  const { session, role } = await requireOperator();
  const zone = await readerZone();
  const page = from ? adminPageAt(from) : null;
  // The server's log is an Owner's to read. Nobody else's client has it.
  const logs = operatorCan(role, "read_server_log");
  const reader = await buildReaderClient(zone, { logs });
  const desk: Desk = { lookups: consoleLookups(reader, zone, undefined, logs), change: (change, words, before) => offerChange(reader, change, words, before), page: (page && NAMES[page]) ?? null, places: PLACES, key: () => answersKey() };
  return apiFor({ id: session.userId, name: session.name }, "offered", await workspaceOf(session), false, session.builderKey ?? (await lateBuilderKey(session.userId)), null, desk);
}
