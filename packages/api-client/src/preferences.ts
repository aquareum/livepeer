import type { Preferences } from "./types";

/** The shapes and lengths a person can start a composer from. */
export const PREFERENCE_ASPECTS: ReadonlyArray<Preferences["defaultAspect"]> = ["16:9", "9:16", "1:1"];
export const PREFERENCE_DURATIONS: ReadonlyArray<number> = [5, 10, 15];

/** What a person has until they choose otherwise. */
export const DEFAULT_PREFERENCES: Readonly<Preferences> = {
  ageConfirmed: false,
  adultContent: false,
  confirmBeforeSpending: true,
  enterSends: true,
  defaultAspect: "16:9",
  defaultDuration: 5,
  memory: true,
  makeMemories: true,
};

const SWITCHES = ["ageConfirmed", "adultContent", "confirmBeforeSpending", "enterSends", "memory", "makeMemories"] as const;

/** A change to preferences named a setting there isn't, or a value that setting can't take. */
export class PreferenceRefused extends Error {
  readonly field: string;

  constructor(field: string, message: string) {
    super(message);
    this.name = "PreferenceRefused";
    this.field = field;
  }
}

/** The settings a request changes. Refuses a setting it doesn't know and a value a setting can't take. */
export function preferencesPatch(input: Record<string, unknown>): Partial<Preferences> {
  const patch: Partial<Preferences> = {};
  for (const [field, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if ((SWITCHES as ReadonlyArray<string>).includes(field)) {
      if (typeof value !== "boolean") throw new PreferenceRefused(field, `${field} is true or false.`);
      patch[field as (typeof SWITCHES)[number]] = value;
    } else if (field === "defaultAspect") {
      const aspect = PREFERENCE_ASPECTS.find((allowed) => allowed === value);
      if (!aspect) throw new PreferenceRefused(field, `defaultAspect is one of ${PREFERENCE_ASPECTS.join(", ")}.`);
      patch.defaultAspect = aspect;
    } else if (field === "defaultDuration") {
      if (typeof value !== "number" || !PREFERENCE_DURATIONS.includes(value)) throw new PreferenceRefused(field, `defaultDuration is one of ${PREFERENCE_DURATIONS.join(", ")} seconds.`);
      patch.defaultDuration = value;
    } else {
      throw new PreferenceRefused(field, `There is no setting called ${field}.`);
    }
  }
  return patch;
}

/**
 * What the instance keeps for a person: only the settings they changed, so a default changed later reaches
 * everyone who never chose. Flat, and never a name, an address or anything else that says who they are.
 */
export type StoredPreferences = Record<string, unknown>;

/** Where preferences are kept, a document a person, found by the provider's opaque id. */
export interface PreferenceStore {
  /** The person's document, or null when they have changed nothing. */
  read(userId: string): Promise<StoredPreferences | null>;
  /** Lays `patch` over the person's document in one step and answers with the result. Other settings are left alone. */
  merge(userId: string, patch: StoredPreferences, at: string): Promise<StoredPreferences>;
  forget(userId: string): Promise<void>;
}

export function memoryPreferenceStore(): PreferenceStore {
  const documents = new Map<string, StoredPreferences>();
  return {
    async read(userId) {
      const found = documents.get(userId);
      return found ? { ...found } : null;
    },
    async merge(userId, patch) {
      const next = { ...documents.get(userId), ...patch };
      documents.set(userId, next);
      return { ...next };
    },
    async forget(userId) {
      documents.delete(userId);
    },
  };
}

/**
 * A whole set of preferences from a stored document. A setting the document doesn't have, one this release
 * doesn't know and a value no longer allowed all read as the default, so a document written by another
 * release can't break a page. Adult content counts only with a confirmed age.
 */
export function preferencesFrom(stored: StoredPreferences | null): Preferences {
  const document = stored ?? {};
  const flag = (key: "confirmBeforeSpending" | "enterSends" | "adultContent" | "memory" | "makeMemories"): boolean => (typeof document[key] === "boolean" ? document[key] : DEFAULT_PREFERENCES[key]);
  const ageConfirmed = typeof document.ageConfirmedAt === "string";
  return {
    ageConfirmed,
    adultContent: ageConfirmed && flag("adultContent"),
    confirmBeforeSpending: flag("confirmBeforeSpending"),
    enterSends: flag("enterSends"),
    defaultAspect: PREFERENCE_ASPECTS.find((allowed) => allowed === document.defaultAspect) ?? DEFAULT_PREFERENCES.defaultAspect,
    defaultDuration: PREFERENCE_DURATIONS.find((allowed) => allowed === document.defaultDuration) ?? DEFAULT_PREFERENCES.defaultDuration,
    memory: flag("memory"),
    makeMemories: flag("makeMemories"),
  };
}

/** A person's preferences, kept (`docs/preferences.md`). */
export interface KeptPreferences {
  get(userId: string): Promise<Preferences>;
  /** Changes some settings. Refuses adult content for someone who hasn't confirmed their age. */
  update(userId: string, patch: Partial<Preferences>): Promise<Preferences>;
  /** Forgets everything kept for a person, their age confirmation included. For a deleted account. */
  forget(userId: string): Promise<void>;
}

export function createPreferences(options: { store: PreferenceStore; now?: () => Date }): KeptPreferences {
  const { store } = options;
  const now = options.now ?? (() => new Date());
  return {
    async get(userId) {
      return preferencesFrom(await store.read(userId));
    },
    async update(userId, patch) {
      const { ageConfirmed, ...settings } = patch;
      const document: StoredPreferences = { ...settings };
      const before = await store.read(userId);
      const at = now().toISOString();
      // When an age was confirmed is the record. Confirming again keeps the first time.
      if (ageConfirmed === true && typeof before?.ageConfirmedAt !== "string") document.ageConfirmedAt = at;
      // Withdrawing the confirmation switches adult content off with it.
      if (ageConfirmed === false) Object.assign(document, { ageConfirmedAt: null, adultContent: false });
      const confirmed = ageConfirmed ?? typeof before?.ageConfirmedAt === "string";
      if (document.adultContent === true && !confirmed) throw new PreferenceRefused("adultContent", "Confirm you're 18 or over before switching adult content on.");
      if (Object.keys(document).length === 0) return preferencesFrom(before);
      return preferencesFrom(await store.merge(userId, document, at));
    },
    forget: (userId) => store.forget(userId),
  };
}
