import type { ComposerValue, SignInReason } from "@livepeer/user-app";

/**
 * What someone had written when they went to sign in, kept in this tab alone until they are back. Another tab, or
 * another site that sends them here, never finds it, so nothing is sent that they didn't press for.
 */
export type Draft = Pick<ComposerValue, "prompt" | "aspect" | "durationSeconds" | "app" | "model" | "cast">;

const KEY = "studio:draft";
/** Someone who comes back after longer has moved on, and finds their words waiting. */
const SENDS_FOR_MS = 15 * 60_000;

interface Kept {
  value: Draft;
  /** Whether they had pressed send. */
  pressed: boolean;
  at: number;
}

export function keepDraft({ prompt, aspect, durationSeconds, app, model, cast }: ComposerValue, reason: SignInReason | null): void {
  const kept: Kept = { value: { prompt, aspect, durationSeconds, app, model, cast }, pressed: reason === "send" && prompt.trim() !== "", at: Date.now() };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // A browser that keeps nothing asks for the words again.
  }
}

/** Takes it out, so it comes back once. */
export function takeDraft(now = Date.now()): { value: Draft; pressed: boolean } | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Kept | null;
    sessionStorage.removeItem(KEY);
    return kept && typeof kept.value?.prompt === "string" ? { value: kept.value, pressed: kept.pressed && now - kept.at < SENDS_FOR_MS } : null;
  } catch {
    return null;
  }
}
