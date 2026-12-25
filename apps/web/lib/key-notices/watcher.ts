import "server-only";

import { env } from "../env";
import { keyNoticeRound } from "./round";

/** How often a server that stays running looks at what apps are waiting to hear of. */
const LOOK_MS = 5_000;

const started = globalThis as { livepeerKeyNotices?: NodeJS.Timeout };

/**
 * Starts the timer behind notices to apps, once per process. One round is left to finish before the next. Where a
 * scheduler runs the instance's rounds (CRON_SECRET is set) there is no timer, and notices go out with the
 * round each minute (`lib/alerts/round.ts`).
 */
export function startKeyNoticeWatcher(): void {
  if (started.livepeerKeyNotices || env("CRON_SECRET")) return;
  let running = false;
  started.livepeerKeyNotices = setInterval(() => {
    if (running) return;
    running = true;
    void keyNoticeRound()
      .catch((cause: unknown) => console.error(`[key-notices] the round failed: ${cause instanceof Error ? cause.message : "unknown error"}`))
      .finally(() => {
        running = false;
      });
  }, LOOK_MS);
  started.livepeerKeyNotices.unref();
}
