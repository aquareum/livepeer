import { creditsFor, type CatalogueModel, type MarkupRule, type Offering, type RunPrice } from "@livepeer/api-client";
import { capabilityOf, usualResolution } from "@livepeer/config/session-apps";

const PROMPT = "A harbour at first light, boats still at anchor";

/** What this instance makes from words alone, and so can ask for in its own way. */
const MAKES: Readonly<Record<string, "image" | "video">> = { "text-to-image": "image", "text-to-video": "video" };

/** A request to start from, for what is asked through the API's own generation call. */
const GENERATION: Record<"image" | "video", Record<string, unknown>> = {
  image: { prompt: PROMPT, aspect: "16:9" },
  video: { prompt: PROMPT, aspect: "16:9", duration_seconds: 5 },
};

/** The price of a run as the person is charged it. One billed by time is priced by the hour, so that it reads as more than nothing. */
export function runPrice(offering: Pick<Offering, "app" | "rate_low" | "rate_high">, rule: MarkupRule): RunPrice | null {
  const { rate_low: low, rate_high: high } = offering;
  if (!low?.price_usd) return null;
  const hourly = low.unit === "seconds";
  const credits = (usd: string) => creditsFor(Number(usd) * (hourly ? 3600 : 1), offering.app, rule);
  return { credits: credits(low.price_usd), most: high?.price_usd ? credits(high.price_usd) : null, per: hourly ? "hour" : "run" };
}

/**
 * How the playground runs a model, or null for one that doesn't answer a single request. `known` says
 * this instance knows how its runners are asked for a picture or a video. Those go through the generation call,
 * which waits and keeps what was made; the rest are sent the request as it is written.
 */
export function runOf({ app, modes }: Offering, { session, known }: { session: boolean; known: boolean }): CatalogueModel["run"] {
  const makes = known ? (MAKES[capabilityOf(app)] ?? null) : null;
  if (!makes && (session || !modes.includes("single-shot"))) return null;
  const request = makes ? { ...GENERATION[makes], ...(makes === "video" ? { resolution: usualResolution(app) } : {}) } : /(^|\/)chat(\/|$)/.test(app) ? { messages: [{ role: "user", content: "Describe a harbour at first light in one line." }] } : { prompt: PROMPT };
  return { makes, request };
}
