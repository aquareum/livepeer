import { generationRequestFrom } from "@livepeer/api-client/generation-request";
import type { CatalogueModel, GenerationRequest, RunPrice } from "@livepeer/api-client/types";

import { offeringLabel } from "../lib/offering";
import type { Money } from "../shell/money";
import type { ApiCall } from "./request-code";

export type { RunPrice };

/** A model that answers a single request. */
export interface PlaygroundModel {
  app: string;
  name: string;
  /** What it makes, for one this instance asks in its own words. Null for one that is sent the request as written. */
  makes: "image" | "video" | null;
  /** A request to start from. */
  request: Record<string, unknown>;
  price: RunPrice | null;
}

/** Those in a catalogue the playground can run, the one to start on first: videos, then pictures, then the rest as they came. */
export function playable(catalogue: ReadonlyArray<CatalogueModel>): PlaygroundModel[] {
  const rank = ({ makes }: PlaygroundModel) => (makes === "video" ? 0 : makes === "image" ? 1 : 2);
  const models = new Map<string, PlaygroundModel>();
  for (const { offering, price, run } of catalogue) if (run && !models.has(offering.app)) models.set(offering.app, { app: offering.app, name: offeringLabel(offering.app), ...run, price });
  return [...models.values()].sort((a, b) => rank(a) - rank(b));
}

/** What the playground's JSON asks for, as the request for a picture or a video. */
export const askedFor = (app: string, kind: "image" | "video", request: Record<string, unknown>): GenerationRequest => generationRequestFrom(kind === "image" ? "image" : "video", app, request);

/** The call to the API that does what the playground does. */
export const callFor = ({ app, makes }: Pick<PlaygroundModel, "app" | "makes">, request: Record<string, unknown>): ApiCall =>
  makes ? { path: "/api/v1/generations", body: { kind: makes, app, ...request }, follow: "/api/v1/generations" } : { path: "/api/v1/run", body: { app, request } };

/** "$0.40 a run", "52–78 credits a run" or "$0.01 an hour, while it runs". */
export function priceWords(price: RunPrice | null, { figure, amount }: Pick<Money, "figure" | "amount">): string {
  if (!price) return "Price not reported";
  const range = price.most !== null && price.most > price.credits ? `${figure(price.credits)}–${amount(price.most)}` : amount(price.credits);
  return `${range} ${price.per === "run" ? "a run" : "an hour, while it runs"}`;
}
