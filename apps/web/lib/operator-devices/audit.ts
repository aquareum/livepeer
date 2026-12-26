import "server-only";

import { randomBytes } from "node:crypto";

import type { OperatorAuditEntry } from "@livepeer/api-client";

import { noteWritten } from "./recording";
import type { AuditFilter, AuditStore } from "./store";

/**
 * How many entries the log keeps; older ones are dropped. Changes are counted apart from the rest, so phones
 * being unlocked and told things never push out who changed what.
 */
export const AUDIT_LIMIT = 2000;
export const CHANGES_LIMIT = 10_000;
/** The most entries one read answers with. */
const READ_MAX = 2000;

/** Who did it and on which phone. A revocation from the web console has no phone. */
export interface AuditActor {
  userId: string;
  name: string;
  deviceId: string | null;
  deviceName: string | null;
}

export interface AuditLog {
  write(event: OperatorAuditEntry["event"], actor: AuditActor, facts?: { operation?: string | null; target?: string | null; detail?: string | null }): Promise<void>;
  /** Newest first. */
  list(limit: number, filter?: AuditFilter): Promise<OperatorAuditEntry[]>;
  /** Everyone with a change in the log, by the name they had at their latest, that latest first. */
  changers(): Promise<Array<{ id: string; name: string }>>;
  /** How many alerts of one sort a phone was sent, or failed to be sent, since a time. `what` is how the alert is named in the log. */
  alertsSince(deviceId: string, what: string, since: number): Promise<number>;
}

/**
 * The record of every change made in the console, from the web, a phone or the API, and of what the team's phones
 * did and were refused: every sign-in, unlock, refusal and revocation. It holds names and ids only, never a token, a key or a request body.
 */
export function auditLog(store: AuditStore, now: () => number = Date.now): AuditLog {
  return {
    async write(event, actor, facts = {}) {
      await store.append(
        {
          id: `aud_${randomBytes(9).toString("base64url")}`,
          at: new Date(now()).toISOString(),
          event,
          user_id: actor.userId,
          user_name: actor.name,
          device_id: actor.deviceId,
          device_name: actor.deviceName,
          operation: facts.operation ?? null,
          target: facts.target ?? null,
          detail: facts.detail ?? null,
        },
        event === "change" ? CHANGES_LIMIT : AUDIT_LIMIT,
      );
      if (event === "change") noteWritten();
    },
    list: (limit, filter) => store.newest(Math.max(1, Math.min(limit, READ_MAX)), filter),
    changers: () => store.changers(),
    alertsSince: (deviceId, what, since) => store.countSince({ event: "alert", deviceId, detailStartsWith: `${what}: `, since: new Date(since).toISOString() }),
  };
}
