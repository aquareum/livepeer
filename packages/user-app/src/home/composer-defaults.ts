import type { Preferences } from "@livepeer/api-client";

import type { Aspect, ComposerValue } from "./composer";

/** What a composer starts from: the person's own choices, or these when they have none or can't be read. */
export interface ComposerDefaults {
  aspect: Aspect;
  durationSeconds: number;
  /** Off, Enter adds a line and ⌘ Enter or Ctrl Enter sends. */
  enterSends: boolean;
}

export const COMPOSER_DEFAULTS: ComposerDefaults = { aspect: "16:9", durationSeconds: 5, enterSends: true };

/** A person's preferences as a composer takes them. Null is a guest, or preferences that couldn't be read. */
export function composerDefaults(preferences: Pick<Preferences, "defaultAspect" | "defaultDuration" | "enterSends"> | null): ComposerDefaults {
  if (!preferences) return COMPOSER_DEFAULTS;
  return { aspect: preferences.defaultAspect, durationSeconds: preferences.defaultDuration, enterSends: preferences.enterSends };
}

/** A composer with nothing written in it yet, at the person's shape and length. */
export function emptyComposer(defaults: ComposerDefaults = COMPOSER_DEFAULTS): ComposerValue {
  return { attachments: [], cast: null, prompt: "", app: null, model: null, aspect: defaults.aspect, durationSeconds: defaults.durationSeconds };
}

/** The keys a composer reads to decide between sending and a new line. */
export interface ComposerKey {
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  /** Part of composing a character, as with an input method: never a send. */
  isComposing: boolean;
}

/**
 * Whether a key press sends the message. With Enter sends on, Enter does and Shift Enter adds a line. Off,
 * Enter adds a line and ⌘ Enter or Ctrl Enter sends, which they also do when it is on.
 */
export function sendsOn(event: ComposerKey, enterSends: boolean): boolean {
  if (event.key !== "Enter" || event.isComposing) return false;
  if (event.metaKey || event.ctrlKey) return true;
  return enterSends && !event.shiftKey;
}
