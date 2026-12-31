import "server-only";

import { SESSION_LASTS_MS } from "@livepeer/api-client";

import { generationStore } from "../generations";
import { buildReaderClient } from "../operator/client";
import type { BeingMade } from "./install";

/**
 * What a restart would lose: what the engine runs now, and what this instance started and hasn't kept yet. What waits in the
 * engine's own queue isn't counted, since it is still there afterwards, and neither is a job of a minute or two from there,
 * which the engine finishes before it stops (`LPB_ASYNC_DRAIN_TIMEOUT_S` in `deploy/compose.yaml`).
 */
export async function countBeingMade(): Promise<BeingMade> {
  const [running, own] = await Promise.all([(await buildReaderClient()).countUnderWay(), generationStore()?.underWay(new Date(Date.now() - SESSION_LASTS_MS), "sessions") ?? 0]);
  return { long: Math.max(running.data.sessions, own), short: running.data.runs };
}
