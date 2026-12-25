import { listedApp } from "@livepeer/config/session-apps";

import type { Offering } from "../types";

/**
 * A hosted model as the network sells it: one offering for each size, named `<app>--<size>`, at one price
 * (docs/generation.md, section 17). The size is the most a request may cost its host. The runner refuses a
 * larger one after it is paid, so the size is picked before the job is sent and never guessed.
 */
interface Size {
  /** The lines a video may have. Null when the size says nothing of them. */
  lines: number | null;
  /** The longest a video may be. Null when the size says nothing of it. */
  seconds: number | null;
}

/** What a request needs of the size it runs in. Null for what it doesn't say, or what doesn't apply to it. */
export interface Needs {
  resolution: string | null;
  seconds: number | null;
}

/**
 * The most one session may cost, in dollars. The bundled signer pays at most 0.0003 ETH at a time
 * (`deploy/config/signer.toml`), so a dearer size would be started and then refused.
 */
const MOST_USD = 0.46;

const LINES = /^(\d+)p/;

/** Reads the end of an offering's name, as `720p5s`, `10s` or `8mp`. Null for one that isn't understood. */
function sizeOf(app: string): Size | null {
  const name = app.slice(listedApp(app).length + 2);
  // Every picture asked for here is under a megapixel, which any size of picture covers.
  if (/^\d+mp$/.test(name)) return { lines: null, seconds: null };
  const found = /^(?:(\d+)p)?(\d+)s$/.exec(name);
  return found ? { lines: found[1] ? Number(found[1]) : null, seconds: Number(found[2]) } : null;
}

const usd = (offering: Offering): number => (offering.rate_high?.unit === "fixed" && offering.rate_high.price_usd !== null ? Number(offering.rate_high.price_usd) : Number.NaN);

const covers = (size: Size, needs: Needs): boolean => {
  const lines = Number(LINES.exec(needs.resolution ?? "")?.[1] ?? 0);
  return (size.lines === null || size.lines >= lines) && (size.seconds === null || size.seconds >= (needs.seconds ?? 0));
};

/** The sizes of an app that this instance can pay for, cheapest first. */
const sizesOf = (app: string, offerings: ReadonlyArray<Offering>): Array<{ offering: Offering; size: Size }> =>
  offerings
    .flatMap((offering) => {
      if (offering.app === app || listedApp(offering.app) !== app || !(usd(offering) <= MOST_USD)) return [];
      const size = sizeOf(offering.app);
      return size ? [{ offering, size }] : [];
    })
    .sort((a, b) => usd(a.offering) - usd(b.offering));

/**
 * The network's offering a request goes to: the app's own, or for one sold by size the cheapest that covers
 * it. Undefined when nobody offers the app, or none of its sizes is large enough.
 */
export function offeringFor(app: string, needs: Needs, offerings: ReadonlyArray<Offering>): Offering | undefined {
  return offerings.find((offering) => offering.app === app) ?? sizesOf(app, offerings).find(({ size }) => covers(size, needs))?.offering;
}

/** What a request body of the caller's own says it needs, in the words the hosted models use. */
export function needsOf(body: Readonly<Record<string, unknown>>): Needs {
  const seconds = Number.parseFloat(String(body.duration ?? ""));
  return { resolution: typeof body.resolution === "string" ? body.resolution : null, seconds: Number.isFinite(seconds) ? seconds : null };
}

/** The network's offerings with each app sold by size listed once, from its cheapest price to its dearest. */
export function listedOnce(offerings: ReadonlyArray<Offering>): Offering[] {
  const seen = new Set(offerings.map((offering) => offering.app));
  return offerings.flatMap((offering) => {
    const app = listedApp(offering.app);
    if (app === offering.app) return [offering];
    if (seen.has(app)) return [];
    seen.add(app);
    const sizes = sizesOf(app, offerings).map((entry) => entry.offering);
    const [first] = sizes;
    if (!first) return [];
    return [{
      ...first,
      app,
      rate_high: sizes.at(-1)?.rate_high ?? first.rate_high,
      // The same runners' operators sell every size, so the sizes aren't added up.
      runner_count: Math.max(...sizes.map((size) => size.runner_count)),
      ready_count: Math.max(...sizes.map((size) => size.ready_count)),
    }];
  });
}
