import { listedApp } from "@livepeer/config/session-apps";

import type { Offering } from "../types";

/**
 * A hosted model as the network sells it: one offering for each size, named `<app>--<size>`, at one price
 * (docs/generation.md, section 17). The size is the most a request may cost its host. The runner refuses a
 * larger one after it is paid, so the size is picked before the session is opened and never guessed.
 */
interface Size {
  /** The lines a video may have. Null when the size says nothing of them, which is any where no size of the app does. */
  lines: number | null;
  /** The longest a video may be. Null when the size says nothing of it. */
  seconds: number | null;
}

/** What a request needs of the size it runs in. Null for what it doesn't say, or what doesn't apply to it. */
export interface Needs {
  resolution: string | null;
  seconds: number | null;
}

const LINES = /^(\d+)p/;
/** What the largest sizes are named by, in lines. */
const NAMED_LINES: Readonly<Record<string, number>> = { "2k": 1440, "4k": 2160 };

/** Reads the end of an offering's name, as `720p5s`, `10s` or `8mp`. Null for one that isn't understood. */
function sizeOf(app: string): Size | null {
  const name = app.slice(listedApp(app).length + 2);
  // Every picture asked for here is under a megapixel, which any size of picture covers.
  if (/^\d+mp$/.test(name)) return { lines: null, seconds: null };
  const found = /^(?:(\d+)p|([24]k))?(\d+)s$/.exec(name);
  return found ? { lines: found[1] ? Number(found[1]) : (NAMED_LINES[found[2] ?? ""] ?? null), seconds: Number(found[3]) } : null;
}

const usd = (offering: Offering): number => (offering.rate_high?.unit === "fixed" && offering.rate_high.price_usd !== null ? Number(offering.rate_high.price_usd) : Number.NaN);

/** `named` is whether some size of the app says its lines: one that doesn't is then for the model's own, which isn't known. */
const covers = (size: Size, needs: Needs, named: boolean): boolean => {
  const lines = Number(LINES.exec(needs.resolution ?? "")?.[1] ?? 0);
  return (size.lines === null ? !named || lines === 0 : size.lines >= lines) && (size.seconds === null || size.seconds >= (needs.seconds ?? 0));
};

/** The sizes of an app that have a price, cheapest first. */
const sizesOf = (app: string, offerings: ReadonlyArray<Offering>): Array<{ offering: Offering; size: Size }> =>
  offerings
    .flatMap((offering) => {
      if (offering.app === app || listedApp(offering.app) !== app || Number.isNaN(usd(offering))) return [];
      const size = sizeOf(offering.app);
      return size ? [{ offering, size }] : [];
    })
    .sort((a, b) => usd(a.offering) - usd(b.offering));

/**
 * The network's offering a request goes to: the app's own, or for one sold by size the cheapest that covers
 * it. Undefined when nobody offers the app, or none of its sizes is large enough.
 */
export function offeringFor(app: string, needs: Needs, offerings: ReadonlyArray<Offering>): Offering | undefined {
  const named = offerings.some((offering) => offering.app !== app && listedApp(offering.app) === app && sizeOf(offering.app)?.lines);
  return offerings.find((offering) => offering.app === app) ?? sizesOf(app, offerings).find(({ size }) => covers(size, needs, named))?.offering;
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
