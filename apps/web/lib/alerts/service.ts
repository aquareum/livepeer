import "server-only";

import type { AuditLog } from "../operator-devices/audit";
import type { AlertTarget, OperatorDeviceSessions } from "../operator-devices/sessions";
import type { OperatorDeviceRecord } from "../operator-devices/store";
import type { AlertsAccess } from "../public-api/operations";
import { validPushToken, type PushNotification, type PushPlatform, type PushSender } from "../push/types";
import { alertNotification, endingNotification, testNotification } from "./compose";
import { decide, type Alert, type AlertState, type Observation } from "./decide";
import type { EmailAlerts } from "./email";
import type { WebhookAlerts } from "./webhook";

/** Test alerts one phone may ask for in an hour. */
export const TESTS_PER_HOUR = 3;
/** How a test alert is named in the audit log. */
const TEST = "test";
/**
 * A round of checks is started at most this often, whoever asks: a timer, a scheduler, a second server, or
 * the same call tried again. Just under a minute, so a caller that is a little early still gets its turn.
 */
export const ROUND_EVERY_MS = 50_000;

/** When Apple or Google last refused the instance's own credentials, by platform. Cleared by a send they accept. */
export type Refusals = Partial<Record<PushPlatform, { at: string; detail: string }>>;

/** Where the instance keeps what it has noticed and said. One method per thing the alerts need of it. */
export interface AlertsStore {
  /** Takes the state through `change` as one step, and answers with whatever else `change` worked out. */
  advance<R>(change: (state: AlertState) => { state: AlertState; result: R }): Promise<R>;
  /** Notes who was told the engine isn't ready, by phone, by email or by the webhook, so "ready again" goes to them and nobody else. */
  setEngineTold(told: string[]): Promise<void>;
  /** Notes who was told funds are low or gone, so "topped up" goes to them and nobody else. */
  setFundsTold(told: string[]): Promise<void>;
  /**
   * Starts a round of checks at `now`, unless one was started less than `every` milliseconds before. The one
   * caller that gets an answer runs the round, and is told when recent jobs were last read; every other
   * caller gets null and does nothing.
   */
  claimRound(now: number, every: number): Promise<{ jobsReadAt: number | null } | null>;
  /** Notes when recent jobs were read. */
  jobsRead(at: number): Promise<void>;
  /** When a round of checks was last started, or null if none ever was. */
  lastRoundAt(): Promise<number | null>;
  refusals(): Promise<Refusals>;
  /** Notes that a platform refused the instance's own credentials, or with null that it has accepted them since. */
  setRefusal(platform: PushPlatform, refusal: { at: string; detail: string } | null): Promise<void>;
}

export interface AlertsDependencies {
  store: AlertsStore;
  sessions: () => OperatorDeviceSessions;
  audit: () => AuditLog;
  sender: () => Promise<PushSender>;
  /** The same alerts by email, to the people who run the instance. */
  emails: () => EmailAlerts;
  /** The same alerts as calls to the instance's webhook. */
  webhook: () => WebhookAlerts;
  /** Whether the instance offers the console on phones. While it doesn't, no phone is sent anything. */
  enabled: () => Promise<boolean>;
  /** The instance's name: every notification's title. */
  name: () => Promise<string>;
  /**
   * Keeps the host from stopping before something started for a request has finished, where the host can
   * stop between requests. Called with each send a request sets off.
   */
  keepAlive?: (work: Promise<unknown>) => void;
  now?: () => number;
}

export interface Alerts extends AlertsAccess {
  /** Takes one observation through the rules and sends what they say to send. */
  observe(observation: Observation): Promise<void>;
  /** Tells phones whose alerts are about to end with their session, and those whose alerts just did. */
  endings(): Promise<void>;
  /** Starts a round of checks if one is due. Null when another was started too recently to start one now. */
  claimRound(): Promise<{ jobsReadAt: number | null } | null>;
  /** Notes that recent jobs were read just now. */
  jobsRead(): Promise<void>;
  /** When a round of checks was last started, or null if none ever was. */
  lastRoundAt(): Promise<number | null>;
  /** When each platform's credentials were last refused. */
  refusals(): Promise<Refusals>;
  /** Resolves when everything being sent has been handed over. */
  settled(): Promise<void>;
}

/**
 * The instance's alerts to the people who run it, on their phones, by email and to a webhook: the rules, who is told, and
 * what happens to each send. Every send to a phone is written to the audit log with the phone it went to; a
 * push token never is. What became of an email is kept beside its person (`email.ts`),
 * and of a call to the webhook with the call (`webhook.ts`).
 */
export function alertsService({ store, sessions, audit, sender, emails, webhook, enabled, name, keepAlive, now = Date.now }: AlertsDependencies): Alerts {
  const sending = new Set<Promise<unknown>>();

  /** Sends one notification to one phone and deals with the answer. True when Apple or Google took it. */
  const send = async (target: AlertTarget, notification: PushNotification, what: string): Promise<boolean> => {
    const result = await (await sender())
      .send({ platform: target.platform, token: target.pushToken, environment: target.environment }, notification)
      .catch(() => ({ outcome: "failed" as const, detail: "unreachable" }));
    const actor = { userId: target.userId, name: target.name, deviceId: target.sessionId, deviceName: target.deviceName };
    await audit().write("alert", actor, { detail: `${what}: ${result.outcome === "sent" ? "sent" : `${result.outcome.replace("gone", "phone not reachable")}${result.detail ? ` (${result.detail})` : ""}`}`.slice(0, 200) });
    if (result.outcome === "gone") await sessions().dropPushToken(target.sessionId);
    if (result.outcome === "refused") await store.setRefusal(target.platform, { at: new Date(now()).toISOString(), detail: result.detail ?? "refused" });
    if (result.outcome === "sent") await store.setRefusal(target.platform, null);
    return result.outcome === "sent";
  };

  /** Sends to several phones at once and answers with the sessions that were reached. */
  const sendAll = async (targets: AlertTarget[], notification: (target: AlertTarget) => PushNotification, what: string): Promise<string[]> => {
    // A phone on a platform the instance holds no credentials for is left out: there is nothing to try, and a
    // line in the audit log for each alert would bury the ones that matter. System and the phone's own Alerts
    // page already say that platform isn't set up.
    const pushes = await sender();
    const offered = targets.filter((target) => pushes.offers(target.platform));
    const reached = (await Promise.all(offered.map(async (target) => ((await send(target, notification(target), what)) ? target.sessionId : null)))).filter((id): id is string => id !== null);
    await sessions().alerted(reached);
    return reached;
  };

  const deliverToPhones = async (alert: Alert, told: string[]): Promise<string[]> => {
    // A report no phone can open yet is for the web, email and the webhook alone.
    if (!(await enabled()) || alert.onPhones === 0) return [];
    const targets = await sessions().alertTargets(alert.kind === "phone_added" ? null : alert.kind, { ...(alert.except ? { except: alert.except } : {}), ...(alert.over ? { only: told } : {}) });
    const title = await name();
    return sendAll(targets, () => alertNotification(title, { ...alert, count: alert.onPhones ?? alert.count }), alert.over ? `${alert.kind}, over` : alert.kind);
  };

  const deliver = async (alert: Alert, told: string[]): Promise<void> => {
    // At once, so a mail server or a webhook that is slow to answer doesn't hold up a phone.
    const reached = (await Promise.all([deliverToPhones(alert, told), emails().deliver(alert, told), webhook().deliver(alert, told)])).flat();
    // "Ready again" and "topped up" go only to those who were told of what they end.
    if (alert.kind === "engine_not_ready") await store.setEngineTold(alert.over ? [] : reached);
    // Low and then gone are two alerts with one end, so whoever was told of either is kept.
    if (alert.kind === "funds_low") await store.setFundsTold(alert.over ? [] : [...new Set([...told, ...reached])]);
  };

  const observe = async (observation: Observation): Promise<void> => {
    // With nobody to tell nothing is noticed, so nothing is used up before there is.
    if (!(await enabled()) && !emails().on() && !webhook().on()) return;
    const step = await store.advance((state) => {
      const next = decide(state, observation, now());
      return { state: next.state, result: { alerts: next.alerts, told: observation.type === "funds" ? state.funds.told : state.engine.told } };
    });
    for (const alert of step.alerts) await deliver(alert, step.told);
  };

  /**
   * Runs something without holding up the request that caused it, and never lets it fail that request. On a
   * host that stops between requests the host is asked to wait for it.
   */
  const background = (work: Promise<unknown>): void => {
    const tracked = work.catch(() => undefined).finally(() => sending.delete(tracked));
    sending.add(tracked);
    keepAlive?.(tracked);
  };

  return {
    offered: async (platform) => (await sender()).offers(platform),
    accepts: validPushToken,
    reportFiled: ({ all, onPhones }) => background(observe({ type: "report_filed", waiting: all, onPhones })),
    phoneAdded: (sessionId) => background(observe({ type: "phone_added", sessionId })),
    // No phone: a notification takes no words but our own, and a phone's console has nowhere to show the rest.
    agentFound: ({ agent, title }) => background(Promise.all([emails().deliverFinding({ agent, title }), webhook().deliverFinding({ agent, title })])),

    async test(session: OperatorDeviceRecord) {
      const alerts = sessions().alerts(session);
      if (alerts.state === "off") return "off";
      const [target] = await sessions().alertTargets(null, { only: [session.id] });
      if (!(await enabled()) || !target) return "not_delivered";
      const title = await name();
      // Every test sent, or tried, is in the audit log, so the log is the count: no process has to remember it.
      if ((await audit().alertsSince(session.id, TEST, now() - 3600_000)) >= TESTS_PER_HOUR) return "limited";
      return (await sendAll([target], () => testNotification(title), TEST)).length > 0 ? "sent" : "not_delivered";
    },

    observe,

    async endings() {
      if (!(await enabled())) return;
      const { warn, ended } = await sessions().alertEndings();
      const days = new Map(warn.map((target) => [target.sessionId, target.daysLeft]));
      const title = await name();
      await sendAll(warn, (target) => endingNotification(title, days.get(target.sessionId) ?? 1), "alerts end soon");
      // Not `sendAll`: these sessions are over, and there is nothing left to note on them.
      await Promise.all(ended.map((target) => send(target, endingNotification(title, null), "alerts ended with the session")));
    },

    claimRound: () => store.claimRound(now(), ROUND_EVERY_MS),
    jobsRead: () => store.jobsRead(now()),
    lastRoundAt: () => store.lastRoundAt(),

    refusals: () => store.refusals(),

    async settled() {
      while (sending.size > 0) await Promise.all([...sending]);
    },
  };
}
