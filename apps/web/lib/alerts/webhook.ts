import "server-only";

import { randomUUID } from "node:crypto";

import type { AgentFinding, TeamAlertKind } from "@livepeer/api-client";

import { ALERT_SETTINGS_PATH } from "../admin-paths";
import { TEAM_ALERT_CHOICES } from "../public-api/operations";
import { SET_IN_ENV } from "../webhook/settings";
import { testMessage, type WebhookMessage, type WebhookResult, type WebhookSender } from "../webhook/send";
import { alertNotification } from "./compose";
import type { Alert } from "./decide";
import { TEST_EVERY_MS } from "./email";
import { alertDetails, findingDetails, type ConsoleBase } from "./email-compose";

/** How long after each try that failed the next one is made. After the last it is given up. */
export const RETRY_AFTER_MS: readonly number[] = [1, 5, 30, 120, 360].map((minutes) => minutes * 60_000);
/** How long a call being made is left alone by everyone else, which is longer than a receiver is given to answer. */
const TRYING_MS = 30_000;
/** How a destination is named among those told of an alert, beside phones' sessions and people emailed. */
const toldAs = (id: string): string => (id === SET_IN_ENV ? "webhook" : `webhook:${id}`);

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

/** What is kept of each destination, named by its id. */
export interface WebhookStore {
  /** Null until someone chooses, which is every kind. */
  kinds(to: string): Promise<string[] | null>;
  /** False when there is no such destination any more. */
  choose(to: string, kinds: TeamAlertKind[]): Promise<boolean>;
  /** Keeps a call that is about to be made, and forgets any still waiting that it makes out of date: the same alert's. */
  add(to: string, delivery: WebhookDelivery, now: number, until: number): Promise<void>;
  /** Notes what became of a try. `next` is when to try again, or null for never. */
  tried(id: string, at: number, problem: string | null, next: number | null): Promise<void>;
  /** Takes the calls that are due another try, each by one caller only until `until`. */
  takeDue(to: string, now: number, until: number): Promise<WebhookDelivery[]>;
  last(to: string): Promise<LastWebhook | null>;
  /** True for the one caller that may send a test now. */
  claimTest(to: string, now: number, every: number): Promise<boolean>;
}

/** One place alerts go, and what calls it. */
export interface AlertSender {
  id: string;
  sender: WebhookSender;
}

export interface WebhookAlertsDependencies {
  store: WebhookStore;
  /** Every destination that can be called. None while nothing is connected. */
  senders: () => Promise<AlertSender[]>;
  name: () => Promise<string>;
  base: () => Promise<ConsoleBase>;
  now?: () => number;
}

export interface WebhookAlerts {
  /** Whether there is a destination. */
  on(): Promise<boolean>;
  /** Whether there is one that would be told something. */
  anyone(): Promise<boolean>;
  /** Tells each destination of an alert it is set to be told of. Answers with those as `told` names them, once their calls are kept: from then on each arrives or is given up. */
  deliver(alert: Alert, told: readonly string[]): Promise<string[]>;
  /** Tells each destination set to hear it what an agent on the team found. */
  deliverFinding(finding: Pick<AgentFinding, "agent" | "title">): Promise<void>;
  /** Makes the calls that are due another try. */
  retry(): Promise<void>;
  view(to: string): Promise<{ kinds: TeamAlertKind[]; last: LastWebhook | null }>;
  choose(to: string, kinds: TeamAlertKind[]): Promise<boolean>;
  test(to: string): Promise<WebhookResult>;
}

/**
 * The instance's alerts as calls to the team's destinations: Slack, Discord, Teams, a pager or a script. They belong to the
 * instance and not to a person, and each has its own choice of alerts. A call is kept before it is made, so a receiver that is down, or an instance that
 * stops half way, doesn't lose it.
 */
export function webhookAlerts({ store, senders, name, base, now = Date.now }: WebhookAlertsDependencies): WebhookAlerts {
  const chosen = async (to: string): Promise<TeamAlertKind[]> => {
    const kinds = await store.kinds(to);
    return TEAM_ALERT_CHOICES.map((choice) => choice.kind).filter((kind) => kinds === null || kinds.includes(kind));
  };

  const attempt = async (through: WebhookSender, { id, message, failures }: WebhookDelivery): Promise<WebhookResult> => {
    const result = await through.send(id, message).catch(() => ({ sent: false as const, problem: "the receiver couldn't be reached" }));
    // Someone is looking at what a test says, and can ask for another.
    const wait = result.sent || message.type === "test" ? undefined : RETRY_AFTER_MS[failures];
    await store.tried(id, now(), result.sent ? null : result.problem, wait === undefined ? null : now() + wait);
    return result;
  };

  const make = async ({ id: to, sender: through }: AlertSender, message: WebhookMessage): Promise<WebhookResult> => {
    const delivery: WebhookDelivery = { id: `msg_${randomUUID()}`, message, failures: 0 };
    await store.add(to, delivery, now(), now() + TRYING_MS);
    return attempt(through, delivery);
  };

  const alertMessage = async (data: Omit<WebhookMessage["data"], "instance">): Promise<WebhookMessage> => ({ type: "alert", timestamp: new Date(now()).toISOString(), data: { instance: await name(), ...data } });

  const pageAt = async (page: string): Promise<string | null> => ((from) => (from ? `${from}${page}` : null))(await base());

  /** The destinations set to be told of a kind. */
  const toldOf = async (kind: string): Promise<AlertSender[]> => {
    const all = await Promise.all((await senders()).map(async (to) => ((await chosen(to.id)).some((entry) => entry === kind) ? to : null)));
    return all.filter((to): to is AlertSender => to !== null);
  };

  return {
    on: async () => (await senders()).length > 0,
    anyone: async () => (await Promise.all((await senders()).map(({ id }) => chosen(id)))).some((kinds) => kinds.length > 0),

    async deliver(alert, told) {
      const details = alertDetails(alert);
      if (!details) return [];
      const to = (await toldOf(alert.kind)).filter(({ id }) => !alert.over || told.includes(toldAs(id)));
      if (to.length === 0) return [];
      const message = await alertMessage({ kind: alert.kind, over: alert.over, title: alertNotification(await name(), alert).body, about: details.about, url: await pageAt(details.page) });
      await Promise.all(to.map((each) => make(each, message)));
      return to.map(({ id }) => toldAs(id));
    },

    async deliverFinding(finding) {
      const to = await toldOf("agent_finding");
      if (to.length === 0) return;
      const { title, about, page } = findingDetails(finding);
      const message = await alertMessage({ kind: "agent_finding", over: false, title, about, url: await pageAt(page) });
      await Promise.all(to.map((each) => make(each, message)));
    },

    async retry() {
      await Promise.all((await senders()).map(async ({ id, sender }) => Promise.all((await store.takeDue(id, now(), now() + TRYING_MS)).map((delivery) => attempt(sender, delivery)))));
    },

    view: async (to) => ({ kinds: await chosen(to), last: await store.last(to) }),
    choose: (to, kinds) => store.choose(to, kinds),

    async test(id) {
      const to = (await senders()).find((each) => each.id === id);
      if (!to) return { sent: false, problem: "it isn't connected" };
      if (!(await store.claimTest(id, now(), TEST_EVERY_MS))) return { sent: false, problem: "one was sent in the last minute" };
      return make(to, testMessage(await name(), await pageAt(ALERT_SETTINGS_PATH), now()));
    },
  };
}
