import { creditsFor, type MarkupRule, type Offering } from "@livepeer/api-client";
import { capabilityOf, resolutionsFor } from "@livepeer/config/session-apps";
import type { PlaygroundModel, RunPrice } from "@livepeer/user-app";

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
export function playgroundModel(offering: Offering, { name, session, known }: { name: string; session: boolean; known: boolean }, rule: MarkupRule): PlaygroundModel | null {
  const { app, modes } = offering;
  const makes = known ? (MAKES[capabilityOf(app)] ?? null) : null;
  if (!makes && (session || !modes.includes("single-shot"))) return null;
  const request = makes ? { ...GENERATION[makes], ...(makes === "video" ? { resolution: resolutionsFor(app)[0] } : {}) } : /(^|\/)chat(\/|$)/.test(app) ? { messages: [{ role: "user", content: "Describe a harbour at first light in one line." }] } : { prompt: PROMPT };
  return { app, name, makes, request, price: runPrice(offering, rule) };
}

/** Videos first, then pictures, then the rest as they came: the first is the one to start on, with its price on the button. */
export const inOrder = (models: ReadonlyArray<PlaygroundModel>): PlaygroundModel[] => {
  const rank = ({ makes }: PlaygroundModel) => (makes === "video" ? 0 : makes === "image" ? 1 : 2);
  return [...models].sort((a, b) => rank(a) - rank(b));
};
