import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import type { AuditActor, AuditLog } from "./audit";

interface Recording {
  /** Who is making the change, once the guard has let them. Nobody is recorded for a change that was never allowed. */
  actor: AuditActor | null;
  /** Whether the change has written its own entry, which says more than the one made for it here. */
  written: boolean;
  /** What the change says it did, when that is better than what is said for it. */
  detail: string | null;
}

const recordings = new AsyncLocalStorage<Recording>();

/** The guard's word on who it let make the change now running (`requireOperator`). */
export function noteActor(actor: AuditActor): void {
  const recording = recordings.getStore();
  if (recording) recording.actor ??= actor;
}

/** What the change now running did, in words, where what it was asked with doesn't say. */
export function noteDetail(detail: string): void {
  const recording = recordings.getStore();
  if (recording) recording.detail = detail;
}

/** The log's word that the change now running has its entry. */
export function noteWritten(): void {
  const recording = recordings.getStore();
  if (recording) recording.written = true;
}

export type Ended<R> = { value: R } | { thrown: unknown };

/** The longest detail an entry keeps. */
const DETAIL_MAX = 200;

/**
 * Makes a change and writes it in the log: who, what, on what and how it ended. A change that writes its own
 * entry isn't written twice. `detail` is asked once the change has ended, and answers null for one that was
 * never made. The change has happened by then, so a log that can't be written is said in the server's own log and
 * never turned into a failure: the person would do it again.
 */
export async function recorded<R>(
  entry: { audit: () => AuditLog; operation: string; target: string | null; actor?: AuditActor; detail: (ended: Ended<R>) => string | null },
  run: () => Promise<R>,
): Promise<R> {
  const recording: Recording = { actor: entry.actor ?? null, written: false, detail: null };
  let ended: Ended<R>;
  try {
    ended = { value: await recordings.run(recording, run) };
  } catch (thrown) {
    ended = { thrown };
  }
  const said = entry.detail(ended);
  if (recording.actor && !recording.written && said !== null) {
    const detail = (("thrown" in ended || said.startsWith(FAILED)) ? said : recording.detail ?? said).slice(0, DETAIL_MAX);
    try {
      await entry.audit().write("change", recording.actor, { operation: entry.operation, target: entry.target?.slice(0, DETAIL_MAX) ?? null, detail });
    } catch (error) {
      console.error(`[console] a change (${entry.operation}) wasn't written to the log: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
  if ("thrown" in ended) throw ended.thrown;
  return ended.value;
}

/** How the detail of a change that wasn't made begins. */
export const FAILED = "failed: ";
