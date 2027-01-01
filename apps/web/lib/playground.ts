import "server-only";

import type { CatalogueModel, Offering } from "@livepeer/api-client";

import { catalogue, studioOfferings } from "./catalogue";
import { pricing } from "./operator/client";
import { runOf, runPrice } from "./playground-models";

/** What the instance offers, each with what it costs the person and how the playground runs it. */
export async function pricedCatalogue(offerings: Offering[]): Promise<CatalogueModel[]> {
  const [entries, made, rule] = await Promise.all([catalogue(offerings), studioOfferings(offerings), pricing()]);
  const known = new Set(made.map(({ app }) => app));
  return entries.map(({ offering, kind, placement, session }) => ({ offering, kind, placement, price: runPrice(offering, rule), run: runOf(offering, { session, known: known.has(offering.app) }) }));
}
