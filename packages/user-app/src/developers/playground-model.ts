import type { Money } from "../shell/money";
import type { ApiCall } from "./request-code";

/** What a run costs the person, in credits: the least and, where compute operators differ, the most. */
export interface RunPrice {
  credits: number;
  most: number | null;
  /** One price for each run, or by the time it takes. */
  per: "run" | "hour";
}

/** A model or service that answers a single request. */
export interface PlaygroundModel {
  app: string;
  name: string;
  /** What it makes, for one this instance asks in its own words. Null for one that is sent the request as written. */
  makes: "image" | "video" | null;
  /** A request to start from. */
  request: Record<string, unknown>;
  price: RunPrice | null;
}

/** The call to the API that does what the playground does. */
export const callFor = ({ app, makes }: Pick<PlaygroundModel, "app" | "makes">, request: Record<string, unknown>): ApiCall =>
  makes ? { path: "/api/v1/generations", body: { kind: makes, app, ...request }, follow: "/api/v1/generations" } : { path: "/api/v1/run", body: { app, request } };

/** "$0.40 a run", "52–78 credits a run" or "$0.01 an hour, while it runs". */
export function priceWords(price: RunPrice | null, { figure, amount }: Pick<Money, "figure" | "amount">): string {
  if (!price) return "Price not reported";
  const range = price.most !== null && price.most > price.credits ? `${figure(price.credits)}–${amount(price.most)}` : amount(price.credits);
  return `${range} ${price.per === "run" ? "a run" : "an hour, while it runs"}`;
}
