import "server-only";

import { cookies } from "next/headers";

import { env, isDev } from "./env";
import { PREVIEW_COOKIE, isPreviewCase, type PreviewCase } from "./preview-cases";

/**
 * Whether this is a local server on sample data, the only place the use cases can be switched between. An
 * instance that anyone else can reach, or that holds engine keys, runs on its own config and nothing else.
 */
export const previewAvailable = (): boolean => isDev && (env("MOCK_ONLY") === "1" || env("MOCK_ONLY") === "true");

/** The use case this browser is looking at, or null for the instance's own config. */
export async function previewCase(): Promise<PreviewCase | null> {
  if (!previewAvailable()) return null;
  try {
    const chosen = (await cookies()).get(PREVIEW_COOKIE)?.value;
    return isPreviewCase(chosen) ? chosen : null;
  } catch {
    // Not in a request: a timer or a script. It runs on the instance's own config.
    return null;
  }
}
