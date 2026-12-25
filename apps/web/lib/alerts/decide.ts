import { LONG_WAIT_S, type OperatorAlertKind, type SpendState } from "@livepeer/api-client";

import { FAILING_JOBS } from "../public-api/operations";

/** The engine must answer the same way on this many checks in a row before anyone is told, so a restart pages nobody. */
export const ENGINE_CHECKS = 2;
/** Failing jobs can alert again only after Status has not listed them for this long. */
export const JOBS_CLEAR_MS = 30 * 60_000;
/** A job left waiting can alert again only after none has waited that long for this long. */
export const QUEUE_CLEAR_MS = 30 * 60_000;
/**
 * Funds can alert again only after they have been enough for this long. What is low depends on the pace of
 * spending, so a busy day going out of the average can end it, and another bring it back, with no money added.
 */
export const FUNDS_CLEAR_MS = 24 * 60 * 60_000;
/** While reports are waiting, phones are told of more at most this often. */
export const REPORTS_EVERY_MS = 60 * 60_000;

/** What is wrong right now and what has been said about it. Kept on disk, so a restart doesn't say it all again. */
export interface AlertState {
  engine: {
    /** Whether phones have been told the engine isn't ready. */
    down: boolean;
    /** Checks in a row that disagree with `down`. */
    streak: number;
    /** The phones that were told, so "ready again" goes to them and nobody else. */
    told: string[];
  };
  jobs: { failing: boolean; lastSeenAt: number | null };
  /** Whether phones have been told a job has been left waiting, and when one last was. */
  queue: { waiting: boolean; lastSeenAt: number | null };
  funds: {
    /** What phones were last told: that funds are low, or gone. */
    level: "enough" | "low" | "out";
    /** What had been put in altogether when they were last seen low or gone, in cents. More than that since is a top-up. */
    fundedCents: number;
    lastSeenAt: number | null;
    /** The phones that were told, so "topped up" goes to them and nobody else. */
    told: string[];
  };
  reports: {
    /** When phones were last told while reports have been waiting. Null once the queue has emptied. */
    lastSentAt: number | null;
    /** Reports were filed since then that nobody has been told about. */
    unannounced: boolean;
  };
}

export const quietState = (): AlertState => ({ engine: { down: false, streak: 0, told: [] }, jobs: { failing: false, lastSeenAt: null }, queue: { waiting: false, lastSeenAt: null }, funds: { level: "enough", fundedCents: 0, lastSeenAt: null, told: [] }, reports: { lastSentAt: null, unannounced: false } });

/** One thing the instance noticed: on the watcher's checks, or as it happened. */
export type Observation =
  | { type: "engine"; ready: boolean }
  /** How many jobs failed in the last hour. */
  | { type: "jobs"; failed: number }
  /** How long the oldest waiting job has waited, in seconds. Null when none is. */
  | { type: "queue"; oldest: number | null }
  /** Whether there is enough left to pay the network with, and what has been put in altogether, in dollars. */
  | { type: "funds"; state: SpendState; fundedUsd: number }
  /** A new report was filed, and this many are waiting now. `onPhones` counts those the console on a phone can show. */
  | { type: "report_filed"; waiting: number; onPhones: number }
  /** How many reports are waiting, on a check. */
  | { type: "reports"; waiting: number; onPhones: number }
  | { type: "phone_added"; sessionId: string };

/** Something to tell phones. It carries a kind and at most a count: the words are composed from those alone. */
export interface Alert {
  kind: OperatorAlertKind | "phone_added";
  /** The engine is ready again, or funds have been topped up. */
  over: boolean;
  /** Funds are gone, and not only low. */
  out: boolean;
  count: number | null;
  /** The same count for a phone, where the console there can show only some of it. Absent: the same. */
  onPhones?: number;
  /** A session that isn't told: the phone that was just added. */
  except: string | null;
}

const alert = (kind: Alert["kind"], fields: Partial<Alert> = {}): Alert => ({ kind, over: false, out: false, count: null, except: null, ...fields });

/**
 * The rules of section 18.9 of docs/mobile/plan.md, as one step: what was known, one observation, what is
 * known now and what to send. An alert is sent when something starts, never for as long as it lasts.
 */
export function decide(previous: AlertState, observation: Observation, now: number): { state: AlertState; alerts: Alert[] } {
  const state = structuredClone(previous);
  switch (observation.type) {
    case "engine": {
      // An answer that agrees with what phones were last told changes nothing and ends any run against it.
      if (observation.ready !== state.engine.down) {
        state.engine.streak = 0;
        return { state, alerts: [] };
      }
      state.engine.streak += 1;
      if (state.engine.streak < ENGINE_CHECKS) return { state, alerts: [] };
      state.engine.streak = 0;
      state.engine.down = !observation.ready;
      return { state, alerts: [alert("engine_not_ready", { over: observation.ready })] };
    }
    case "jobs": {
      if (observation.failed >= FAILING_JOBS) {
        const started = !state.jobs.failing;
        state.jobs = { failing: true, lastSeenAt: now };
        return { state, alerts: started ? [alert("jobs_failing", { count: observation.failed })] : [] };
      }
      if (state.jobs.failing && state.jobs.lastSeenAt !== null && now - state.jobs.lastSeenAt >= JOBS_CLEAR_MS) state.jobs = { failing: false, lastSeenAt: null };
      return { state, alerts: [] };
    }
    case "queue": {
      if (observation.oldest !== null && observation.oldest >= LONG_WAIT_S) {
        const started = !state.queue.waiting;
        state.queue = { waiting: true, lastSeenAt: now };
        return { state, alerts: started ? [alert("jobs_waiting", { count: Math.floor(observation.oldest / 60) })] : [] };
      }
      if (state.queue.waiting && state.queue.lastSeenAt !== null && now - state.queue.lastSeenAt >= QUEUE_CLEAR_MS) state.queue = { waiting: false, lastSeenAt: null };
      return { state, alerts: [] };
    }
    case "funds": {
      // Before anything is put in there is nothing to run out of. Funding says what to do then.
      if (observation.fundedUsd <= 0) return { state, alerts: [] };
      const fundedCents = Math.round(observation.fundedUsd * 100);
      const { level, told } = state.funds;
      if (observation.state !== "active") {
        const found = observation.state === "blocked" ? "out" : "low";
        state.funds = { level: found, fundedCents, lastSeenAt: now, told };
        // From gone to low is told too: jobs run again, and not for long.
        return { state, alerts: level === found ? [] : [alert("funds_low", { out: found === "out" })] };
      }
      if (level === "enough") return { state, alerts: [] };
      const toppedUp = fundedCents > state.funds.fundedCents;
      if (!toppedUp && state.funds.lastSeenAt !== null && now - state.funds.lastSeenAt < FUNDS_CLEAR_MS) return { state, alerts: [] };
      state.funds = quietState().funds;
      return { state, alerts: toppedUp ? [alert("funds_low", { over: true })] : [] };
    }
    case "report_filed": {
      if (state.reports.lastSentAt === null || now - state.reports.lastSentAt >= REPORTS_EVERY_MS) {
        state.reports = { lastSentAt: now, unannounced: false };
        return { state, alerts: [alert("reports_waiting", { count: observation.waiting, onPhones: observation.onPhones })] };
      }
      state.reports.unannounced = true;
      return { state, alerts: [] };
    }
    case "reports": {
      if (observation.waiting === 0) {
        state.reports = { lastSentAt: null, unannounced: false };
        return { state, alerts: [] };
      }
      // Reports filed inside the hour are said together once the hour is up.
      if (state.reports.unannounced && state.reports.lastSentAt !== null && now - state.reports.lastSentAt >= REPORTS_EVERY_MS) {
        state.reports = { lastSentAt: now, unannounced: false };
        return { state, alerts: [alert("reports_waiting", { count: observation.waiting, onPhones: observation.onPhones })] };
      }
      return { state, alerts: [] };
    }
    case "phone_added":
      return { state, alerts: [alert("phone_added", { except: observation.sessionId })] };
  }
}
