import "server-only";

import { randomBytes, randomUUID } from "node:crypto";

import { noticeAddress } from "@livepeer/api-client";

import { ALERT_SETTINGS_PATH } from "../admin-paths";
import { mockMode } from "../auth/secret";
import { env } from "../env";
import { instance } from "../instance";
import { callPublic } from "../key-notices/send";
import { addedDestinations, type AddedDestination, type ConnectedWebhook } from "./destinations";
import { SERVICE_NAMES, SET_IN_ENV, readWebhook, serviceAt, signingKey, type WebhookService, type WebhookSettings } from "./settings";
import { testMessage, webhookSender, type Post, type WebhookSender } from "./send";

/** The most places the team's alerts go. Every alert is a call to each. */
export const MOST_DESTINATIONS = 10;
const NAME_MAX = 40;

/** One place the whole team's alerts go, in what may be shown of it. */
export interface AlertDestination {
  id: string;
  name: string;
  /** Null when it can't be told. */
  service: WebhookService | null;
  /** All of the address that may be shown. */
  host: string | null;
  /** Whether it is set where the instance runs, which the console can't change. */
  fixed: boolean;
  /** Why it can't be called, in words safe to show. Null when it can. */
  problem: string | null;
}

/** A destination the console can't add, in words for whoever typed it. */
export class DestinationRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DestinationRefused";
  }
}

const settingsOf = ({ service, url, secret }: ConnectedWebhook): WebhookSettings => ({ service, url, host: new URL(url).host, key: secret === null ? null : signingKey(secret) });

/** What was typed into the console is held to the public internet, as a shared key's address is. */
const guarded: Post = (url, headers, body) => callPublic(new URL(url), headers, body);

/** In mock-only mode nobody is contacted: every call is kept as it is, so there is nothing more to record. */
const senderFor = (settings: WebhookSettings, call?: Post): WebhookSender => (mockMode() ? { send: async () => ({ sent: true }) } : webhookSender(settings, Date.now, call));

/** Every place the team's alerts go: the one set where the instance runs, then those added in the console. No receiver is asked anything. */
export async function alertDestinations(): Promise<AlertDestination[]> {
  const set = readWebhook(env);
  const fixed: AlertDestination[] = !set
    ? []
    : set.ok
      ? [{ id: SET_IN_ENV, name: set.value.service === "other" ? set.value.host : SERVICE_NAMES[set.value.service], service: set.value.service, host: set.value.host, fixed: true, problem: null }]
      : [{ id: SET_IN_ENV, name: "Webhook", service: null, host: null, fixed: true, problem: set.problem }];
  const added = (await addedDestinations().list()).map(({ id, name, webhook }): AlertDestination =>
    webhook === "unreadable"
      ? { id, name, service: null, host: null, fixed: false, problem: "SESSION_SECRET has changed since it was added, so its address can't be read" }
      : { id, name, service: webhook.service, host: new URL(webhook.url).host, fixed: false, problem: null },
  );
  return [...fixed, ...added];
}

/** What calls each of them that can be called. */
export async function alertSenders(): Promise<Array<{ id: string; sender: WebhookSender }>> {
  const set = readWebhook(env);
  const added = (await addedDestinations().list()).flatMap(({ id, webhook }) => (webhook === "unreadable" ? [] : [{ id, sender: senderFor(settingsOf(webhook), guarded) }]));
  return [...(set?.ok ? [{ id: SET_IN_ENV, sender: senderFor(set.value) }] : []), ...added];
}

/**
 * Adds an address typed into the console. A service gets a test first and is kept only if it takes it. Anything else is
 * signed, and can't check that until it has the secret this answers with, once.
 */
export async function addDestination({ service, name: typedName, address: typed }: { service: WebhookService; name: string; address: string }): Promise<{ id: string; secret: string | null }> {
  const name = typedName.trim();
  if (!name || name.length > NAME_MAX) throw new DestinationRefused(`Give it a name of up to ${NAME_MAX} characters.`);
  const address = noticeAddress(typed);
  if (!address.ok) throw new DestinationRefused(address.problem);
  const belongs = serviceAt(address.url);
  if ((service === "slack" || service === "discord") && belongs !== service) throw new DestinationRefused(`That isn't an address ${SERVICE_NAMES[service]} gives for a webhook. Copy it again from there.`);
  if (belongs !== "other" && belongs !== service) throw new DestinationRefused(`That address is ${SERVICE_NAMES[belongs]}'s. Choose ${SERVICE_NAMES[belongs]} above.`);
  const url = address.url.href;
  const set = readWebhook(env);
  if (set?.ok && set.value.url === url) throw new DestinationRefused("Alerts already go there. It is set where the instance runs.");
  const check = (added: AddedDestination[]) => {
    const same = added.find(({ webhook }) => webhook !== "unreadable" && webhook.url === url);
    if (same) throw new DestinationRefused(`Alerts already go there, as ${same.name}.`);
    if (added.length >= MOST_DESTINATIONS) throw new DestinationRefused(`Alerts can go to ${MOST_DESTINATIONS} places. Remove one first.`);
  };
  // Before the test is sent, and again as it is kept: another owner may have added one meanwhile.
  check(await addedDestinations().list());

  const webhook: ConnectedWebhook = { service, url, secret: service === "other" ? `whsec_${randomBytes(32).toString("base64")}` : null };
  if (webhook.secret === null) {
    const { name: called, domain } = await instance();
    const result = await senderFor(settingsOf(webhook), guarded).send(`msg_${randomUUID()}`, testMessage(called, domain ? `https://${domain}${ALERT_SETTINGS_PATH}` : null, Date.now()));
    if (!result.sent) throw new DestinationRefused(`A test didn't arrive, so nothing was added: ${result.problem}.`);
  }
  return { id: await addedDestinations().add(name, webhook, check), secret: webhook.secret };
}

/** Forgets one added in the console. Answers with its name, or null when there is none. */
export const removeDestination = (id: string): Promise<string | null> => addedDestinations().remove(id);
