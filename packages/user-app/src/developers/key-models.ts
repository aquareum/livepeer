import { byModel, makes, modelOf, modelWords } from "@livepeer/api-client/makes";
import type { Offering, StudioMedium } from "@livepeer/api-client/types";
import { usualResolution } from "@livepeer/config/session-apps";

import type { KeyModel } from "./key-terms";
import { callFor } from "./playground-model";
import type { UseAKeyProps } from "./use-a-key";

/** What a key can be held to: each model on offer once, whatever sizes it is sold in. */
export function keyModels(offerings: ReadonlyArray<Offering>): KeyModel[] {
  const seen = new Set<string>();
  return byModel(offerings, (offering) => offering).flatMap(({ model, group }) => (seen.has(model) ? [] : (seen.add(model), [{ model, group, name: modelWords(model), makes: makes(model) }])));
}

const PROMPT = "A harbour at first light, boats still at anchor";

/** A call to start from, for the first thing that is made from words alone here: a video, or else a picture. */
export function exampleCall(mediums: ReadonlyArray<StudioMedium>): Pick<UseAKeyProps, "call" | "model"> {
  for (const kind of ["video", "image"] as const) {
    const mode = mediums.find((medium) => medium.kind === kind)?.modes.find(({ available, needs_input, inputs }) => available && !needs_input && !inputs.some(({ required }) => required));
    if (!mode) continue;
    const request = { prompt: PROMPT, aspect: "16:9", ...(kind === "video" ? { duration_seconds: 5, resolution: usualResolution(mode.app) } : {}) };
    return { call: callFor({ app: mode.app, makes: kind }, request), model: modelOf(mode.app) };
  }
  return { call: null, model: null };
}
