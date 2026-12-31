import "server-only";

import { generationStore } from "../generations";
import { buildReaderClient } from "../operator/client";

/** As far back as anything still being made can have been asked for. */
const RECENT_MS = 2 * 3_600_000;

/** Everything a restart would lose: what the engine runs now, and what this instance was asked for and hasn't kept yet. */
export async function countBeingMade(): Promise<number> {
  const [running, asked] = await Promise.all([(await buildReaderClient()).countUnderWay(), generationStore()?.underWay(new Date(Date.now() - RECENT_MS)) ?? 0]);
  return Math.max(running.data, asked);
}
