import { byModel, makes, modelOf, modelWords } from "@livepeer/api-client/makes";
import type { Offering } from "@livepeer/api-client/types";

import type { KeyModel } from "./key-terms";
import { callFor, type PlaygroundModel } from "./playground-model";
import type { UseAKeyProps } from "./use-a-key";

/** What a key can be held to: each model on offer once, whatever sizes it is sold in. */
export function keyModels(offerings: ReadonlyArray<Offering>): KeyModel[] {
  const seen = new Set<string>();
  return byModel(offerings, (offering) => offering).flatMap(({ model, group }) => (seen.has(model) ? [] : (seen.add(model), [{ model, group, name: modelWords(model), makes: makes(model) }])));
}

/** The call a new key starts from: the one the playground would start on. */
export const exampleCall = (model: PlaygroundModel | undefined): Pick<UseAKeyProps, "call" | "model"> => (model ? { call: callFor(model, model.request), model: modelOf(model.app) } : { call: null, model: null });
