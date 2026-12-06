import type { AgentModel, AppModel, Offering } from "./types";

interface RunnerDescription {
  metadata: string | null;
}

/**
 * The model a runner serves, read from its description. Three shapes are live: the standard envelope
 * (`model.name`, `limits.context_tokens`), one with `model_name` beside `limits`, and an operator's own
 * (`model_id`, `max_context`).
 * Anything else, or no model, is `null`.
 */
export function runnerModel(metadata: string | null): { model: string; context_tokens: number | null } | null {
  if (!metadata) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(metadata);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  const envelope = typeof record.model === "object" && record.model !== null ? (record.model as Record<string, unknown>) : null;
  const limits = typeof record.limits === "object" && record.limits !== null ? (record.limits as Record<string, unknown>) : null;
  const model = typeof envelope?.name === "string" ? envelope.name : typeof record.model_name === "string" ? record.model_name : typeof record.model_id === "string" ? record.model_id : null;
  if (!model) return null;
  const context = typeof limits?.context_tokens === "number" ? limits.context_tokens : typeof record.max_context === "number" ? record.max_context : null;
  return { model, context_tokens: context };
}

/** The model behind one app, from all its runners; `null` when none of them name one. */
export function appModel(app: string, runners: ReadonlyArray<RunnerDescription>): AppModel | null {
  const found = runners.flatMap((runner) => runnerModel(runner.metadata) ?? []);
  if (found.length === 0) return null;
  const names = [...new Set(found.map((entry) => entry.model.toLowerCase()))].map((lower) => found.find((entry) => entry.model.toLowerCase() === lower)?.model ?? lower);
  const contexts = found.flatMap((entry) => (entry.context_tokens === null ? [] : [entry.context_tokens]));
  return { app, model: names.join(" or "), context_tokens: contexts.length > 0 ? Math.max(...contexts) : null };
}

/** A language app: plain `chat`, or one with a model in its name (`<owner>/chat/<model>`). */
const LANGUAGE_APP = /^chat$|(^|\/)chat\//;

export function isLanguageApp(app: string): boolean {
  return LANGUAGE_APP.test(app);
}
/** An app that turns text into vectors: plain `embeddings`, or one with a model in its name. */
const EMBEDDING_APP = /^embeddings$|(^|\/)embeddings\//;

export function isEmbeddingApp(app: string): boolean {
  return EMBEDDING_APP.test(app);
}
/** Whether anything on offer can run the agent, its model named or not. */
export function hasLanguageModel(offerings: ReadonlyArray<Pick<Offering, "app">>): boolean {
  return offerings.some((offering) => isLanguageApp(offering.app));
}
const NAMED_MODEL = /(^|\/)chat\/([^/]+)$/;

/**
 * The language models on offer, from discovery and what each app's runners say. An app is named
 * by its runners' model, or failing that by the model in its name; a plain app whose model is
 * unknown is left out (Auto still uses it).
 */
export function agentModelsFrom(offerings: ReadonlyArray<Offering>, models: ReadonlyArray<AppModel>): AgentModel[] {
  const byApp = new Map(models.map((model) => [model.app, model]));
  const found = new Map<string, AgentModel>();
  for (const offering of offerings) {
    if (!LANGUAGE_APP.test(offering.app)) continue;
    const described = byApp.get(offering.app);
    const model = described?.model ?? NAMED_MODEL.exec(offering.app)?.[2];
    if (!model) continue;
    const busy = offering.ready_count === 0;
    const earlier = found.get(offering.app);
    // Discovery can list an app once per pricing unit: free if any listing is.
    found.set(offering.app, earlier ? { ...earlier, busy: earlier.busy && busy } : { app: offering.app, model, context_tokens: described?.context_tokens ?? null, busy });
  }
  return [...found.values()];
}
