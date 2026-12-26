import "server-only";

import { randomUUID } from "node:crypto";

import type { AgentFinding, TeamAlertKind } from "@livepeer/api-client";

import { ALERT_SETTINGS_PATH } from "../admin-paths";
import { TEAM_ALERT_CHOICES } from "../public-api/operations";
import type { WebhookMessage, WebhookResult, WebhookSender } from "../webhook/send";
import { alertNotification } from "./compose";
import type { Alert } from "./decide";
import { TEST_EVERY_MS } from "./email";
import { alertDetails, findingDetails, type ConsoleBase } from "./email-compose";

/** How long after each try that failed the next one is made. After the last it is given up. */
export const RETRY_AFTER_MS: readonly number[] = [1, 5, 30, 120, 360].map((minutes) => minutes * 60_000);
/** How long a call being made is left alone by everyone else, which is longer than a receiver is given to answer. */
const TRYING_MS = 30_000;
/** How the webhook is named among those told of an alert, beside phones' sessions and people emailed. */
const TOLD = "webhook";

/** A call that was made, or is still to be. */
export interface WebhookDelivery {
  id: string;
  message: WebhookMessage;
  /** How many times it was tried and failed. */
  failures: number;
}

/** The latest call: when it was made or last tried, why it didn't arrive, and whether it will be tried again. */
export interface LastWebhook {
  at: string;
  problem: string | null;
  again: boolean;
}

export interface WebhookStore {
  /** Null until someone chooses, which is every kind. */
  kinds(): Promise<string[] | null>;
  choose(kinds: TeamAlertKind[]): Promise<void>;
  /** Keeps a call that is about to be made, and forgets any still waiting that it makes out of date: the same alert's. */
  add(delivery: WebhookDelivery, now: number, until: number): Promise<void>;
  /** Notes what became of a try. `next` is when to try again, or null for never. */
  tried(id: string, at: number, problem: string | null, next: number | null): Promise<void>;
  /** Takes the calls that are due another try, each by one caller only until `until`. */
  takeDue(now: number, until: number): Promise<WebhookDelivery[]>;
  last(): Promise<LastWebhook | null>;
  /** True for the one caller that may send a test now. */
  claimTest(now: number, every: number): Promise<boolean>;
}

export interface WebhookAlertsDependencies {
  store: WebhookStore;
  /** Null while no webhook is connected. */
  sender: () => WebhookSender | null;
  name: () => Promise<string>;
  base: () => Promise<ConsoleBase>;
  now?: () => number;
}

export interface WebhookAlerts {
  /** Whether a webhook is connected. */
  on(): boolean;
  /** Whether it is, and it would be told something. */
  anyone(): Promise<boolean>;
  /** Tells the webhook of an alert it is set to be told of. Answers with it as `told` names it, once the call is kept: from then on it arrives or is given up. */
  deliver(alert: Alert, told: readonly string[]): Promise<string[]>;
  /** Tells the webhook what an agent on the team found, if it is set to be told. */
  deliverFinding(finding: Pick<AgentFinding, "agent" | "title">): Promise<void>;
  /** Makes the calls that are due another try. */
  retry(): Promise<void>;
  view(): Promise<{ kinds: TeamAlertKind[]; last: LastWebhook | null }>;
  choose(kinds: TeamAlertKind[]): Promise<void>;
  test(): Promise<WebhookResult>;
}

/**
 * The instance's alerts as calls to one address, for Slack, a pager or a script. It belongs to the instance
 * and not to a person. A call is kept before it is made, so a receiver that is down, or an instance that
 * stops half way, doesn't lose it.
 */
export function webhookAlerts({ store, sender, name, base, now = Date.now }: WebhookAlertsDependencies): WebhookAlerts {
  const chosen = async (): Promise<TeamAlertKind[]> => {
    const kinds = await store.kinds();
    return TEAM_ALERT_CHOICES.map((choice) => choice.kind).filter((kind) => kinds === null || kinds.includes(kind));
  };

  const attempt = async (through: WebhookSender, { id, message, failures }: WebhookDelivery): Promise<WebhookResult> => {
    const result = await through.send(id, message).catch(() => ({ sent: false as const, problem: "the receiver couldn't be reached" }));
    // Someone is looking at what a test says, and can ask for another.
    const wait = result.sent || message.type === "test" ? undefined : RETRY_AFTER_MS[failures];
    await store.tried(id, now(), result.sent ? null : result.problem, wait === undefined ? null : now() + wait);
    return result;
  };

  const make = async (through: WebhookSender, type: WebhookMessage["type"], data: Omit<WebhookMessage["data"], "instance">): Promise<WebhookResult> => {
    const delivery: WebhookDelivery = { id: `msg_${randomUUID()}`, message: { type, timestamp: new Date(now()).toISOString(), data: { instance: await name(), ...data } }, failures: 0 };
    await store.add(delivery, now(), now() + TRYING_MS);
    return attempt(through, delivery);
  };

  const pageAt = async (page: string): Promise<string | null> => ((from) => (from ? `${from}${page}` : null))(await base());

  return {
    on: () => sender() !== null,
    anyone: async () => sender() !== null && (await chosen()).length > 0,

    async deliver(alert, told) {
      const through = sender();
      const details = alertDetails(alert);
      if (!through || !details || !(await chosen()).some((kind) => kind === alert.kind) || (alert.over && !told.includes(TOLD))) return [];
      await make(through, "alert", { kind: alert.kind, over: alert.over, title: alertNotification(await name(), alert).body, about: details.about, url: await pageAt(details.page) });
      return [TOLD];
    },

    async deliverFinding(finding) {
      const through = sender();
      if (!through || !(await chosen()).includes("agent_finding")) return;
      const { title, about, page } = findingDetails(finding);
      await make(through, "alert", { kind: "agent_finding", over: false, title, about, url: await pageAt(page) });
    },

    async retry() {
      const through = sender();
      if (!through) return;
      await Promise.all((await store.takeDue(now(), now() + TRYING_MS)).map((delivery) => attempt(through, delivery)));
    },

    view: async () => ({ kinds: await chosen(), last: await store.last() }),
    choose: (kinds) => store.choose(kinds),

    async test() {
      const through = sender();
      if (!through) return { sent: false, problem: "no webhook is connected" };
      if (!(await store.claimTest(now(), TEST_EVERY_MS))) return { sent: false, problem: "one was sent in the last minute" };
      return make(through, "test", { kind: null, over: false, title: "Alerts reach this webhook", about: "This is a test sent from the console. Nothing needs doing.", url: await pageAt(ALERT_SETTINGS_PATH) });
    },
  };
}
