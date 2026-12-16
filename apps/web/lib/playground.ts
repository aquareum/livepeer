import "server-only";

import type { Offering } from "@livepeer/api-client";
import { offeringLabel, type PlaygroundModel } from "@livepeer/user-app";

import { catalogue, studioOfferings } from "./catalogue";
import { pricing } from "./operator/client";
import { inOrder, playgroundModel } from "./playground-models";

/** What the instance offers that the playground can run, the one to start on first. */
export async function playgroundModels(offerings: Offering[]): Promise<PlaygroundModel[]> {
  const [entries, made, rule] = await Promise.all([catalogue(offerings), studioOfferings(offerings), pricing()]);
  const known = new Set(made.map(({ app }) => app));
  const seen = new Set<string>();
  return inOrder(
    entries.flatMap(({ offering, session }) => {
      if (seen.has(offering.app)) return [];
      seen.add(offering.app);
      return playgroundModel(offering, { name: offeringLabel(offering.app), session, known: known.has(offering.app) }, rule) ?? [];
    }),
  );
}
