import "server-only";

import { startTheLine } from "@livepeer/api-client";

import { keptBuilderKey } from "../builder-keys";
import { env } from "../env";
import { instance } from "../instance";
import { media } from "../media";
import { doorNow } from "../updates/install";
import { generationStore } from "./index";

/** How often a line is looked for. */
const LOOK_MS = 5_000;

const started = globalThis as { livepeerLine?: NodeJS.Timeout };
const open = async (): Promise<boolean> => (await doorNow()) === "open";
const report = (message: string): void => console.error(`[line] ${message}`);

/** Sends what waited in line while an update went in, once it is in and the engine answers. */
export async function lineRound(): Promise<number> {
  const store = generationStore();
  if (!store || !(await store.hasLine()) || !(await open())) return 0;
  const config = await instance();
  const url = config.engine?.url ?? env("ENGINE_URL");
  if (!url) return 0;
  // Asked first, so that none is sent into nothing while the engine is still starting.
  const ready = await fetch(new URL("/readyz", url), { cache: "no-store", signal: AbortSignal.timeout(4000) }).then((answer) => answer.ok, () => false);
  if (!ready) return 0;
  return startTheLine({ store, media: media(), engineUrl: url, keyOf: keptBuilderKey, open, background: (work) => void work.catch(() => undefined), report });
}

/**
 * Starts the timer behind the line, once per process. Only the Compose bundle installs updates by itself, so only
 * there does anything ever wait in one. One round is left to finish before the next.
 */
export function startLineWatcher(): void {
  if (started.livepeerLine || env("LIVEPEER_BUNDLE") !== "1") return;
  let running = false;
  started.livepeerLine = setInterval(() => {
    if (running) return;
    running = true;
    void lineRound()
      .catch((cause: unknown) => report(`the round failed: ${cause instanceof Error ? cause.message : "unknown error"}`))
      .finally(() => {
        running = false;
      });
  }, LOOK_MS);
  started.livepeerLine.unref();
}
