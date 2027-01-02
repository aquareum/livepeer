import "server-only";

import type { CatalogueModel, MarkupRule, Offering } from "@livepeer/api-client";

import { catalogue, studioOfferings } from "./catalogue";
import { runOf, runPrice } from "./playground-models";

/** What the instance offers, each with what it costs the person, by the rule they are charged by, and how the playground runs it. */
export async function pricedCatalogue(offerings: Offering[], rule: MarkupRule): Promise<CatalogueModel[]> {
  const [entries, made] = await Promise.all([catalogue(offerings), studioOfferings(offerings)]);
  const known = new Set(made.map(({ app }) => app));
  return entries.map(({ offering, kind, placement, session }) => ({ offering, kind, placement, price: runPrice(offering, rule), run: runOf(offering, { session, known: known.has(offering.app) }) }));
}
