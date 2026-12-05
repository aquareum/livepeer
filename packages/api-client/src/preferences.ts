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
};

const SWITCHES = ["ageConfirmed", "adultContent", "confirmBeforeSpending", "enterSends"] as const;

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
