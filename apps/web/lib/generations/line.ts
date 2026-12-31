import "server-only";

import { driveUnasked, startTheLine, type LineOptions } from "@livepeer/api-client";

import { keptBuilderKey } from "../builder-keys";
import { env } from "../env";
import { instance } from "../instance";
import { media } from "../media";
import { doorNow } from "../updates/install";
import { generationStore } from "./index";

/** How often both are looked for. */
const LOOK_MS = 2_000;

const started = globalThis as { livepeerLine?: NodeJS.Timeout; livepeerDriving?: Set<string> };
const open = async (): Promise<boolean> => (await doorNow()) === "open";
const report = (message: string): void => console.error(`[line] ${message}`);

/**
 * Takes up the videos whose server stopped while they were being made, and sends what waited in line while an update went
 * in. Neither happens while one is going in: it may still be taken away again, with everything this writes down.
 */
export async function lineRound(): Promise<number> {
  const store = generationStore();
  if (!store || (await doorNow()) === "closed") return 0;
  const config = await instance();
  const url = config.engine?.url ?? env("ENGINE_URL");
  if (!url) return 0;
  const options: LineOptions = { store, media: media(), engineUrl: url, keyOf: keptBuilderKey, open, background: (work) => void work.catch(() => undefined), report };
  await driveUnasked({ ...options, driving: (started.livepeerDriving ??= new Set()) });
  if (!(await store.hasLine()) || !(await open())) return 0;
  // Asked first, so that none is sent into nothing while the engine is still starting.
  const ready = await fetch(new URL("/readyz", url), { cache: "no-store", signal: AbortSignal.timeout(4000) }).then((answer) => answer.ok, () => false);
  return ready ? startTheLine(options) : 0;
}

/** Starts the timer behind both, once per process. One round is left to finish before the next. */
export async function startLineWatcher(): Promise<void> {
  if (started.livepeerLine) return;
  // In the Compose bundle this is the only server, so whoever was copying a result as it stopped is gone.
  if (env("LIVEPEER_BUNDLE") === "1") await generationStore()?.letGoOfAll().catch((cause: unknown) => report(`the last server's copies weren't let go: ${cause instanceof Error ? cause.message : "unknown error"}`));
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
