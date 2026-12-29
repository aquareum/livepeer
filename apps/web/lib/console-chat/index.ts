import "server-only";

import type { ApiClient } from "@livepeer/api-client";

import { ADMIN_PATHS, adminPageAt } from "../admin-paths";
import { apiFor, workspaceOf } from "../api";
import { lateBuilderKey } from "../builder-keys";
import { buildReaderClient, requireOperator } from "../operator/client";
import { readerZone } from "../reader-zone";
import { answersKey } from "./budget";
import { consoleLookups } from "./lookups";

/** Where a change is made, since the chat makes none. */
const PLACES = [
  "Models: switch a model on or off, and its price.",
  "Compute: block a GPU operator.",
  "Jobs: cancel a waiting job.",
  "Customers and Team: invite people, add to their budget, suspend them.",
  "Funding: add money.",
  "API: make or revoke keys.",
  "Settings: name, colours, sign-up.",
  "Alerts: what is wrong now. System: checks and versions.",
];

const NAMES: Partial<Record<keyof typeof ADMIN_PATHS, string>> = { jobs: "Jobs", costs: "Costs", models: "Models", compute: "Compute", system: "System", funding: "Funding" };

/**
 * The console's chat, for whoever is asking: the API client of the person signed in, whose own budget pays for what they
 * have made, with the lookups of someone who runs the instance. Refuses anyone who doesn't. The lookups hold the
 * reader token whatever the person's role, so a chat reads and changes nothing.
 */
export async function consoleChat(from: string | null = null): Promise<ApiClient> {
  const { session } = await requireOperator();
  const zone = await readerZone();
  const page = from ? adminPageAt(from) : null;
  const desk = { lookups: consoleLookups(await buildReaderClient(zone), zone), page: (page && NAMES[page]) ?? null, places: PLACES, key: () => answersKey() };
  return apiFor({ id: session.userId, name: session.name }, "offered", await workspaceOf(session), false, session.builderKey ?? (await lateBuilderKey(session.userId)), null, desk);
}
