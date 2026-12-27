import "server-only";

import { apiFor } from "./api";
import { mockMode } from "./auth/secret";
import { env } from "./env";
import { KEPT_MS, appModels } from "./models";

/** Often enough that what was read is never too old to show. */
const READ_MS = KEPT_MS / 2;
/** The engine is asked about one app at a time, and there are hundreds. This many are asked at once. */
const AT_ONCE = 8;

const started = globalThis as { livepeerModels?: NodeJS.Timeout };

/** Asks every app on offer what it runs. These are reads, and cost nothing. */
export async function readModels(): Promise<void> {
  const offerings = (await (await apiFor(null)).listOfferings()).data;
  for (let at = 0; at < offerings.length; at += AT_ONCE) await appModels(offerings.slice(at, at + AT_ONCE), true);
}

/**
 * Reads what the models say about themselves as the server starts, and again every half hour, so that nobody opening
 * Create waits while each one is asked. Once per process. Where a scheduler runs the instance's rounds (CRON_SECRET is
 * set) no server stays running to keep it, and the first page to need it asks.
 */
export function startModelsWatcher(): void {
  if (started.livepeerModels || env("CRON_SECRET") || mockMode()) return;
  // One that can't be read is asked again by the next page that needs it.
  const read = () => void readModels().catch(() => undefined);
  read();
  started.livepeerModels = setInterval(read, READ_MS);
  started.livepeerModels.unref();
}
