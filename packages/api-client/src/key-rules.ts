import { ApiKeyRefused, checkedBounds, type ApiKeyRecord, type KeyChange } from "./api-keys";
import { MAX_SPENDING_LIMIT, least } from "./spending";
import { isSharedAccount } from "./shared-account";

/**
 * What the owners of an instance hold everyone's own keys to (`docs/api-keys.md`, section 16). A person can hold a key of
 * theirs to less, never to more. The rules are laid over a key each time it is read, and no key is rewritten: one made before
 * a rule is held to it too, and has back what its person chose when the rule goes. Shared keys are the owners' own, and aren't held to them.
 */
export interface KeyRules {
  /** How many days a key works before it has to be replaced. Null: for as long as its person likes. */
  maxDays: number | null;
  /** The most one key may spend in a calendar month (UTC), in credits. */
  limitCredits: number | null;
  /** The only models a key may run, by their names before any size. */
  models: string[] | null;
}

export interface SavedKeyRules extends KeyRules {
  /** When `maxDays` was last changed. A key made before then has its days counted from here, so that none stops the moment a rule is made. */
  daysSince: string | null;
}

export interface KeyRulesStore {
  read(): Promise<SavedKeyRules>;
  write(rules: SavedKeyRules): Promise<void>;
}

export const NO_KEY_RULES: SavedKeyRules = { maxDays: null, limitCredits: null, models: null, daysSince: null };
export const MAX_KEY_DAYS = 3650;
const DAY_MS = 86_400_000;


/** Rules as they are kept, from what was asked for. Refuses anything that isn't one. */
export function checkedRules({ maxDays, limitCredits, models }: KeyRules, before: SavedKeyRules, now: number): SavedKeyRules {
  const whole = (value: number | null, most: number) => value === null || (Number.isInteger(value) && value >= 1 && value <= most);
  if (!whole(maxDays, MAX_KEY_DAYS)) throw new ApiKeyRefused("ends", "Choose how long a key can last.");
  if (!whole(limitCredits, MAX_SPENDING_LIMIT)) throw new ApiKeyRefused("limit", "That spending limit isn’t an amount.");
  const daysSince = maxDays === null ? null : maxDays === before.maxDays ? before.daysSince : new Date(now).toISOString();
  return { maxDays, limitCredits, models: checkedBounds({ models }, now).models ?? null, daysSince };
}

type Held = Pick<ApiKeyRecord, "createdAt" | "replacedAt" | "expiresAt" | "models" | "limitCredits">;

/** The last moment the rules let a key work. Its days start again when it is replaced, since what is out there is then a new key. */
export function latestEnd({ createdAt, replacedAt }: Pick<Held, "createdAt" | "replacedAt">, { maxDays, daysSince }: SavedKeyRules): string | null {
  if (maxDays === null) return null;
  const from = Math.max(...[createdAt, replacedAt, daysSince].map((at) => (at ? Date.parse(at) : 0)));
  return new Date(from + maxDays * DAY_MS).toISOString();
}

/** A key as the rules leave it: the stricter of what its person chose and what the owners did. */
export function heldTo<Key extends Held>(key: Key, rules: SavedKeyRules): Key {
  const latest = latestEnd(key, rules);
  const { models } = rules;
  return {
    ...key,
    expiresAt: latest !== null && (key.expiresAt === null || Date.parse(latest) < Date.parse(key.expiresAt)) ? latest : key.expiresAt,
    limitCredits: least(key.limitCredits, rules.limitCredits),
    // May leave none: a key for a model that is no longer allowed runs nothing, and never everything.
    models: models === null ? key.models : key.models === null ? models : key.models.filter((model) => models.includes(model)),
  };
}

/** Which rules a key is held to: nobody's own ones aren't. */
export const rulesFor = (userId: string, rules: SavedKeyRules): SavedKeyRules => (isSharedAccount(userId) ? NO_KEY_RULES : rules);

/** Refuses a change that asks for more than the rules allow. Leaving something open is fine: the rule is then what holds. */
export function refuseLooser({ limitCredits, expiresAt, models }: KeyChange, rules: SavedKeyRules, latest: string | null): void {
  if (limitCredits != null && rules.limitCredits !== null && limitCredits > rules.limitCredits) throw new ApiKeyRefused("limit", "That’s more than a key here may spend in a month. Choose a lower limit.");
  // A day is chosen whole, so the last one may end a little after the moment the rule does.
  if (expiresAt && latest !== null && Date.parse(expiresAt) > Date.parse(latest) + DAY_MS) throw new ApiKeyRefused("ends", `A key here lasts ${rules.maxDays} ${rules.maxDays === 1 ? "day" : "days"} at most. Choose an earlier date, or replace the key to start its days again.`);
  if (models && rules.models !== null && models.some((model) => !rules.models?.includes(model))) throw new ApiKeyRefused("models", "One of those models isn’t allowed for keys here. Choose from the ones on the list.");
}

/** Keeps the rules in memory: tests and sample data. */
export function memoryKeyRulesStore(kept: SavedKeyRules = NO_KEY_RULES): KeyRulesStore {
  let rules = kept;
  return { read: async () => rules, write: async (next) => void (rules = next) };
}

/** Rules as they were saved, whatever was saved. Null for anything that isn't rules, which mustn't read as having none. */
export function readKeyRules(saved: unknown): SavedKeyRules | null {
  const value = (typeof saved === "object" && saved !== null ? saved : {}) as Record<string, unknown>;
  const count = (of: unknown): of is number | null => of === null || (typeof of === "number" && of >= 1);
  const { maxDays, limitCredits, models, daysSince } = value;
  if (!count(maxDays) || !count(limitCredits) || !(models === null || (Array.isArray(models) && models.every((model) => typeof model === "string"))) || !(daysSince === null || typeof daysSince === "string")) return null;
  return { maxDays, limitCredits, models: models as string[] | null, daysSince };
}
