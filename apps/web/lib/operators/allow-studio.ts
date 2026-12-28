"use server";

import { TrustedAppRefused, trustedApps } from "../agents/trusted";
import { hostedStudio, studioAllowed } from "../hosted-studio";
import { requireOperator } from "../operator/client";
import { origin } from "../origin";

/**
 * Lets the Studio anyone can use sign this instance's people in. It takes no address: the only one is the instance's own
 * setting. Pressed twice, it is let in once.
 */
export async function allowStudioAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  const { session } = await requireOperator("manage_keys");
  const studio = hostedStudio();
  if (!studio) return { ok: false, error: "There is no Studio to allow." };
  if (await studioAllowed(studio)) return { ok: true };
  try {
    await trustedApps().add({ userId: session.userId, name: session.name }, { name: studio.name, redirectUri: studio.redirectUri }, await origin());
  } catch (error) {
    if (!(error instanceof TrustedAppRefused)) throw error;
    // Someone else on the team pressed it a moment ago.
    if (!(await studioAllowed(studio))) return { ok: false, error: error.message };
  }
  return { ok: true };
}
