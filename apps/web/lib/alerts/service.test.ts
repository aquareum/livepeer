import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { auditLog } from "../operator-devices/audit";
import { ABSOLUTE_DAYS, ALERTS_WARNING_DAYS, operatorDeviceSessions } from "../operator-devices/sessions";
import { emptyDatabase, everythingKept, testDatabase, useTestDatabase } from "../data/testing";
import { TEST_CHALLENGE, TEST_SECRET, TEST_VERIFIER, testAudit, testOperatorDevices, testPhone } from "../operator-devices/testing";
import type { PushNotification, PushResult, PushSender, PushTarget } from "../push/types";
import type { EmailMessage, EmailSender } from "../email/types";
import { operatorTeam } from "../operators/team";
import { postgresOperatorTeamStore } from "../operators/postgres";
import { emailAlerts, TEST_EVERY_MS } from "./email";
import { postgresEmailChoiceStore } from "./email-postgres";
import { RETRY_AFTER_MS, webhookAlerts } from "./webhook";
import { postgresWebhookStore } from "./webhook-postgres";
import type { WebhookMessage } from "../webhook/send";
import { addDestination, removeDestination } from "../webhook";
import { SET_IN_ENV } from "../webhook/settings";
import { postgresAlertsStore } from "./postgres";
import { ROUND_EVERY_MS, TESTS_PER_HOUR, alertsService } from "./service";

useTestDatabase();
beforeEach(emptyDatabase);

const DAY = 86_400_000;
const sam = { userId: "usr_demo_sam", name: "Sam Whitfield", email: "sam@example.test", role: "operator" as const };
const rae = { userId: "usr_demo_rae", name: "Rae Lindqvist", email: "rae@example.test", role: "operator" as const };
const ALL = ["engine_not_ready", "jobs_failing", "jobs_waiting", "funds_low", "reports_waiting"] as const;

/** An instance with a sender that hands over what it is given, or answers as it is told to for a push token. */
function setup() {
  const clock = { now: Date.parse("2026-11-21T09:00:00Z") };
  const now = () => clock.now;
  const devices = testOperatorDevices();
  const audit = auditLog(testAudit(), now);
  const sessions = operatorDeviceSessions(devices, TEST_SECRET, audit, now);
  const store = postgresAlertsStore(testDatabase());
  const sent: Array<{ target: PushTarget; notification: PushNotification }> = [];
  const answers = new Map<string, PushResult>();
  const offers = { ios: true, android: true };
  const sender: PushSender = {
    offers: (platform) => offers[platform],
    async send(target, notification) {
      sent.push({ target, notification });
      return answers.get(target.token) ?? { outcome: "sent", detail: null };
    },
  };
  const flags = { enabled: true };
  // Who runs the instance, as the team list has them: their rows are where their choices are kept.
  const team = operatorTeam(postgresOperatorTeamStore(testDatabase(), TEST_SECRET), TEST_SECRET, now);
  const emailed: Array<{ to: string; message: EmailMessage }> = [];
  const mail = { connected: false, problem: null as string | null };
  const mailer: EmailSender = {
    async send(to, message) {
      emailed.push({ to, message });
      return mail.problem ? { sent: false, problem: mail.problem } : { sent: true };
    },
  };
  const emails = emailAlerts({ store: postgresEmailChoiceStore(testDatabase()), team: () => team.operators(), sender: () => (mail.connected ? mailer : null), name: async () => "Livepeer", base: async () => "https://video.example.test", now });
  const subjects = (to: string) => emailed.filter((entry) => entry.to === to).map((entry) => entry.message.subject.replace("Livepeer: ", ""));
  // The instance's webhook: what it was called with, and whether it answers.
  const calls: Array<{ to: string; id: string; message: WebhookMessage }> = [];
  const receiver = { connected: false, ids: [SET_IN_ENV], problem: null as string | null };
  const webhook = webhookAlerts({
    store: postgresWebhookStore(testDatabase()),
    senders: async () => (receiver.connected ? receiver.ids.map((to) => ({ id: to, sender: { send: async (id, message) => (calls.push({ to, id, message }), receiver.problem ? { sent: false, problem: receiver.problem } : { sent: true }) } })) : []),
    name: async () => "Livepeer",
    base: async () => "https://video.example.test",
    now,
  });
  const called = () => calls.map((call) => call.message.data.title);
  const alerts = alertsService({ store, sessions: () => sessions, audit: () => audit, sender: async () => sender, emails: () => emails, webhooks: () => webhook, enabled: async () => flags.enabled, name: async () => "Livepeer", now });

  let phones = 0;
  const enrol = async (identity: typeof sam, deviceName: string, kinds: readonly (typeof ALL)[number][] | null = ALL, platform: "ios" | "android" = "ios") => {
    const code = (await sessions.issueCode({ identity, challenge: TEST_CHALLENGE, platform }))!;
    const issued = (await sessions.redeemCode({ code, verifier: TEST_VERIFIER, deviceName, platform, publicKey: testPhone().rawPublicKey }))!;
    phones += 1;
    const pushToken = platform === "ios" ? String(phones).repeat(64).slice(0, 64).replace(/[^0-9a-f]/g, "a") : `fcm-token-${phones}-${"x".repeat(40)}`;
    const session = async () => (await sessions.find(issued.token))!;
    if (kinds) await sessions.setAlerts(await session(), { kinds: [...kinds], pushToken, environment: "production" });
    return { id: issued.device.id, token: issued.token, pushToken, session };
  };
  const bodies = () => sent.map((entry) => entry.notification.body);
  const to = (pushToken: string) => sent.filter((entry) => entry.target.token === pushToken).map((entry) => entry.notification.body);
  const events = async () => (await audit.list(200)).filter((entry) => entry.event === "alert");
  return { webhook, calls, called, receiver, team, emails, emailed, mail, subjects, clock, sessions, store, alerts, sent, answers, offers, flags, enrol, bodies, to, events };
}

const engineDown = async (alerts: ReturnType<typeof setup>["alerts"]) => {
  await alerts.observe({ type: "engine", ready: false });
  await alerts.observe({ type: "engine", ready: false });
};
const engineUp = async (alerts: ReturnType<typeof setup>["alerts"]) => {
  await alerts.observe({ type: "engine", ready: true });
  await alerts.observe({ type: "engine", ready: true });
};

describe("what an agent on the team found", () => {
  const found = { agent: "Night watch", by: "agent" as const, title: "Eight <b>video</b> jobs failed at one GPU operator", proposal: null };

  it("goes to the webhook and to whoever asked for it by email, as the agent's words, and to no phone", async () => {
    const { alerts, enrol, sent, emails, emailed, calls, receiver, mail, team } = setup();
    receiver.connected = mail.connected = true;
    await team.add(sam, "owner", "setup");
    await team.add(rae, "member", sam.userId);
    await emails.choose(rae.userId, ["agent_finding"]);
    await enrol(sam, "Sam's iPhone");
    alerts.agentFound(found);
    await alerts.settled();
    expect(sent).toEqual([]);
    // Not Sam, an owner who has chosen nothing: an owner isn't emailed what agents find without asking.
    expect(emailed.map(({ to }) => to)).toEqual([rae.email]);
    expect(emailed[0]?.message.subject).toBe(`Livepeer: Night watch says: ${found.title}`);
    expect(emailed[0]?.message.html).not.toContain("<b>");
    expect(emailed[0]?.message.text).toContain("Open Alerts: https://video.example.test/console/alerts");
    expect(calls[0]?.message.data).toMatchObject({ kind: "agent_finding", over: false, title: `Night watch says: ${found.title}`, url: "https://video.example.test/console/alerts" });
  });

  it("says what an agent wants to do in our words, and names nobody", async () => {
    const { alerts, emails, emailed, calls, receiver, mail, team } = setup();
    receiver.connected = mail.connected = true;
    await team.add(sam, "owner", "setup");
    await emails.choose(sam.userId, ["agent_finding"]);
    alerts.agentFound({ agent: "Night watch", by: "agent", title: "300 jobs in 10 minutes.", proposal: { change: "suspend_account", target: "usr_ines", amount: null, asks: "suspend Inés Castellanos", did: "suspended Dana", effect: "", decision: null } });
    await alerts.settled();
    expect(emailed[0]?.message.subject).toBe("Livepeer: Night watch wants to suspend an account");
    expect(emailed[0]?.message.text).toContain("It says: 300 jobs in 10 minutes. Nothing changes until someone approves it.");
    expect(emailed[0]?.message.text).toContain("Approve or decline: https://video.example.test/console/alerts");
    expect(JSON.stringify([emailed, calls])).not.toMatch(/Castellanos|usr_ines/);
  });

  it("isn't sent to someone who turned it off, and goes on without the webhook when that is", async () => {
    const { alerts, emails, webhook, emailed, calls, receiver, mail, team } = setup();
    receiver.connected = mail.connected = true;
    await team.add(sam, "owner", "setup");
    await emails.choose(sam.userId, ["funds_low"]);
    await webhook.choose(SET_IN_ENV, ["funds_low"]);
    alerts.agentFound(found);
    await alerts.settled();
    expect([emailed.length, calls.length]).toEqual([0, 0]);
  });

  it("is each tried again by itself: a second one doesn't take the first one's place", async () => {
    const { alerts, webhook, calls, receiver, clock } = setup();
    Object.assign(receiver, { connected: true, problem: "the receiver answered 500" });
    alerts.agentFound(found);
    await alerts.settled();
    alerts.agentFound({ ...found, title: "Costs stopped syncing" });
    await alerts.settled();
    receiver.problem = null;
    clock.now += 2 * 60_000;
    await webhook.retry();
    expect(new Set(calls.slice(2).map((call) => call.message.data.title)).size).toBe(2);
  });
});

describe("who is told", () => {
  it("every phone that chose the kind, and no phone that switched it off", async () => {
    const { alerts, enrol, to } = setup();
    const everything = await enrol(sam, "Sam's iPhone");
    const reportsOnly = await enrol(rae, "Rae's Pixel", ["reports_waiting"], "android");
    const none = await enrol(rae, "Rae's iPad", null);
    await engineDown(alerts);
    await alerts.observe({ type: "jobs", failed: 14 });
    await alerts.observe({ type: "queue", oldest: 725 });
    await alerts.observe({ type: "report_filed", waiting: 3 });
    expect(to(everything.pushToken)).toEqual(["The engine isn't ready", "14 jobs failed in the last hour", "The oldest job has waited 12 minutes", "3 reports are waiting"]);
    expect(to(reportsOnly.pushToken)).toEqual(["3 reports are waiting"]);
    expect(to(none.pushToken)).toEqual([]);
  });

  it('"ready again" only the phones that were told it wasn\'t, and never a phone with the engine switched off', async () => {
    const { alerts, sessions, enrol, to } = setup();
    const told = await enrol(sam, "Sam's iPhone");
    const reportsOnly = await enrol(rae, "Rae's Pixel", ["reports_waiting"], "android");
    await engineDown(alerts);
    // Someone who turned alerts on while it was down was never told it was down.
    const late = await enrol(rae, "Rae's iPhone");
    await engineUp(alerts);
    expect(to(told.pushToken)).toEqual(["The engine isn't ready", "The engine is ready again"]);
    expect(to(late.pushToken)).toEqual([]);
    expect(to(reportsOnly.pushToken)).toEqual([]);

    // And someone who switched the engine off while it was down hears nothing more about it.
    await engineDown(alerts);
    await sessions.setAlerts(await told.session(), { kinds: ["reports_waiting"], pushToken: told.pushToken, environment: "production" });
    await engineUp(alerts);
    expect(to(told.pushToken)).toEqual(["The engine isn't ready", "The engine is ready again", "The engine isn't ready"]);
  });

  it('"topped up" the phones told that funds were low or gone, whichever they heard, and nobody else', async () => {
    const { alerts, enrol, to } = setup();
    const funds = (state: "active" | "at_risk" | "blocked", fundedUsd = 100) => alerts.observe({ type: "funds", state, fundedUsd });
    const first = await enrol(sam, "Sam's iPhone");
    await funds("at_risk");
    const second = await enrol(rae, "Rae's iPhone");
    await funds("blocked");
    const late = await enrol(rae, "Rae's Pixel", ["funds_low"], "android");
    const other = await enrol(rae, "Rae's iPad", ["reports_waiting"]);
    await funds("active", 300);
    expect(to(first.pushToken)).toEqual(["Funds are running low", "Funds have run out and jobs have stopped", "Funds have been topped up"]);
    expect(to(second.pushToken)).toEqual(["Funds have run out and jobs have stopped", "Funds have been topped up"]);
    expect([to(late.pushToken), to(other.pushToken)]).toEqual([[], []]);
  });

  it("every other phone when a phone is added, whatever each chose, and not the phone itself", async () => {
    const { alerts, enrol, to } = setup();
    const reportsOnly = await enrol(sam, "Sam's iPhone", ["reports_waiting"]);
    const added = await enrol(rae, "Rae's iPhone");
    alerts.phoneAdded(added.id);
    await alerts.settled();
    expect(to(reportsOnly.pushToken)).toEqual(["A phone was added to the console"]);
    expect(to(added.pushToken)).toEqual([]);
  });

  it("nobody, and nothing is used up, while the console is off on phones", async () => {
    const { alerts, flags, enrol, bodies } = setup();
    const phone = await enrol(sam, "Sam's iPhone");
    flags.enabled = false;
    await engineDown(alerts);
    alerts.reportFiled(2);
    alerts.phoneAdded("opd_other");
    await alerts.settled();
    await alerts.endings();
    expect(await alerts.test(await phone.session())).toBe("not_delivered");
    expect(bodies()).toEqual([]);
    // Switched back on, a report is news again.
    flags.enabled = true;
    alerts.reportFiled(3);
    await alerts.settled();
    expect(bodies()).toEqual(["3 reports are waiting"]);
  });
});

describe("what happens to a send", () => {
  it("is written down with the phone it went to and whether it was accepted, and never the push token", async () => {
    const { alerts, enrol, events } = setup();
    const phone = await enrol(sam, "Sam's iPhone");
    await engineDown(alerts);
    await engineUp(alerts);
    expect((await events()).map((entry) => [entry.user_name, entry.device_name, entry.detail])).toEqual([
      ["Sam Whitfield", "Sam's iPhone", "engine_not_ready, over: sent"],
      ["Sam Whitfield", "Sam's iPhone", "engine_not_ready: sent"],
    ]);
    expect(await everythingKept()).not.toContain(phone.pushToken);
  });

  it("drops a push token Apple or Google calls dead, and shows the phone as not reached", async () => {
    const { alerts, sessions, answers, enrol, events, bodies } = setup();
    const phone = await enrol(sam, "Sam's iPhone");
    answers.set(phone.pushToken, { outcome: "gone", detail: "Unregistered" });
    alerts.reportFiled(1);
    await alerts.settled();
    expect(sessions.alerts(await phone.session())).toMatchObject({ state: "not_reaching", lastAlertAt: null });
    expect((await events())[0]?.detail).toBe("reports_waiting: phone not reachable (Unregistered)");
    // Nothing more is sent to it.
    await engineDown(alerts);
    expect(bodies()).toEqual(["1 report is waiting"]);
  });

  it("remembers that the instance's own credentials were refused, per platform, until a send is accepted", async () => {
    const { alerts, sessions, answers, enrol, events } = setup();
    const iphone = await enrol(sam, "Sam's iPhone");
    const pixel = await enrol(rae, "Rae's Pixel", ALL, "android");
    answers.set(iphone.pushToken, { outcome: "refused", detail: "InvalidProviderToken" });
    alerts.reportFiled(1);
    await alerts.settled();
    expect(await alerts.refusals()).toEqual({ ios: { at: "2026-11-21T09:00:00.000Z", detail: "InvalidProviderToken" } });
    expect((await events()).map((entry) => entry.detail).sort()).toEqual(["reports_waiting: refused (InvalidProviderToken)", "reports_waiting: sent"]);
    // The phone keeps its push token: the fault is the instance's.
    expect(sessions.alerts(await iphone.session()).state).toBe("on");
    expect(sessions.alerts(await pixel.session()).lastAlertAt).toBe("2026-11-21T09:00:00.000Z");

    answers.delete(iphone.pushToken);
    await engineDown(alerts);
    expect(await alerts.refusals()).toEqual({});
  });

  it("keeps the push token and says so when an alert couldn't be handed over, or the sender throws", async () => {
    const world = setup();
    const phone = await world.enrol(sam, "Sam's iPhone");
    world.answers.set(phone.pushToken, { outcome: "failed", detail: "unreachable" });
    world.alerts.reportFiled(1);
    await world.alerts.settled();
    expect((await world.events())[0]?.detail).toBe("reports_waiting: failed (unreachable)");
    expect(world.sessions.alerts(await phone.session()).state).toBe("on");
  });
});

describe("the test alert", () => {
  it("reaches the phone that asked, three times an hour", async () => {
    const { alerts, clock, enrol, to, events } = setup();
    const phone = await enrol(sam, "Sam's iPhone", ["reports_waiting"]);
    const other = await enrol(rae, "Rae's iPhone");
    for (let attempt = 0; attempt < TESTS_PER_HOUR; attempt += 1) expect(await alerts.test(await phone.session())).toBe("sent");
    expect(await alerts.test(await phone.session())).toBe("limited");
    expect(to(phone.pushToken)).toEqual(Array.from({ length: TESTS_PER_HOUR }, () => "Alerts reach this phone."));
    expect(to(other.pushToken)).toEqual([]);
    expect((await events())[0]?.detail).toBe("test: sent");
    // The limit is each phone's own, and lifts with the hour.
    expect(await alerts.test(await other.session())).toBe("sent");
    clock.now += 3_600_001;
    expect(await alerts.test(await phone.session())).toBe("sent");
  });

  it("says alerts are off, or that it wasn't delivered", async () => {
    const { alerts, answers, enrol } = setup();
    const off = await enrol(sam, "Sam's iPad", null);
    expect(await alerts.test(await off.session())).toBe("off");
    const dead = await enrol(rae, "Rae's iPhone");
    answers.set(dead.pushToken, { outcome: "gone", detail: "Unregistered" });
    expect(await alerts.test(await dead.session())).toBe("not_delivered");
    // Now that it is known to be unreachable, there is nothing to send to.
    expect(await alerts.test(await dead.session())).toBe("not_delivered");
  });
});

describe("alerts that end with the session", () => {
  it("tells the phone a few days before, and once when they have ended", async () => {
    const { alerts, clock, enrol, to, events } = setup();
    const phone = await enrol(sam, "Sam's iPhone");
    clock.now += (ABSOLUTE_DAYS - ALERTS_WARNING_DAYS) * DAY;
    await alerts.endings();
    await alerts.endings();
    expect(to(phone.pushToken)).toEqual(["Alerts from Livepeer stop on this phone in 3 days. Sign in to the console to keep them."]);
    clock.now += ALERTS_WARNING_DAYS * DAY + 1;
    await alerts.endings();
    await alerts.endings();
    expect(to(phone.pushToken)).toEqual([
      "Alerts from Livepeer stop on this phone in 3 days. Sign in to the console to keep them.",
      "Alerts from Livepeer have stopped on this phone. Sign in to the console to turn them back on.",
    ]);
    expect((await events()).map((entry) => entry.detail)).toEqual(["alerts ended with the session: sent", "alerts end soon: sent"]);
  });

  it("tells a revoked phone nothing, not even that", async () => {
    const { alerts, sessions, clock, enrol, bodies } = setup();
    const phone = await enrol(sam, "Sam's iPhone");
    await sessions.revoke(phone.id, { userId: "usr_demo_rae", name: "Rae Lindqvist", deviceId: null, deviceName: null });
    clock.now += ABSOLUTE_DAYS * DAY + 1;
    await alerts.endings();
    await engineDown(alerts);
    expect(bodies()).toEqual([]);
  });
});

describe("a round of checks", () => {
  it("is started by one caller at a time, a little under a minute apart, whoever asks", async () => {
    const { alerts, clock } = setup();
    expect(await alerts.lastRoundAt()).toBeNull();
    expect(await alerts.claimRound()).toEqual({ jobsReadAt: null });
    // A second server, a scheduler as well as a timer, or the same call tried again: nothing to do.
    expect(await alerts.claimRound()).toBeNull();
    clock.now += ROUND_EVERY_MS - 1;
    expect(await alerts.claimRound()).toBeNull();
    clock.now += 1;
    expect(await alerts.claimRound()).toEqual({ jobsReadAt: null });
    expect(await alerts.lastRoundAt()).toBe(clock.now);
  });

  it("remembers when recent jobs were read, for whichever caller runs the next round", async () => {
    const { alerts, clock } = setup();
    await alerts.claimRound();
    await alerts.jobsRead();
    const readAt = clock.now;
    clock.now += 60_000;
    expect(await alerts.claimRound()).toEqual({ jobsReadAt: readAt });
  });
});

it("leaves out a phone on a platform it can't send to, without a line in the audit log each time", async () => {
  const { alerts, offers, enrol, to, sent, events } = setup();
  const iphone = await enrol(sam, "Sam's iPhone");
  const pixel = await enrol(sam, "Sam's Pixel", ALL, "android");
  offers.android = false;
  await engineDown(alerts);
  await alerts.settled();
  expect(to(iphone.pushToken)).toEqual(["The engine isn't ready"]);
  expect(to(pixel.pushToken)).toEqual([]);
  expect((await events()).filter((entry) => entry.device_name === "Sam's Pixel")).toEqual([]);
  // It wasn't told the engine was down, so it isn't told it is back. Its alerts stay on for the next one.
  offers.android = true;
  await engineUp(alerts);
  await alerts.settled();
  expect(sent.filter((entry) => entry.target.token === pixel.pushToken)).toEqual([]);
  expect((await pixel.session()).alerts?.pushSealed).toBeTruthy();
});

it("says whether a platform can be sent to, and whether a push token is that platform's", async () => {
  const { alerts, offers } = setup();
  offers.android = false;
  expect([await alerts.offered("ios"), await alerts.offered("android")]).toEqual([true, false]);
  expect(alerts.accepts("ios", "ab".repeat(32))).toBe(true);
  expect(alerts.accepts("ios", "not hex")).toBe(false);
});

describe("by email", () => {
  const funds = (state: "active" | "at_risk" | "blocked", fundedUsd = 100) => ({ type: "funds" as const, state, fundedUsd });
  /** An instance with a mail server, an owner, a member and no phones. */
  const office = async () => {
    const made = setup();
    made.mail.connected = true;
    made.flags.enabled = false;
    await made.team.add(sam, "owner", "setup");
    await made.team.add(rae, "member", sam.userId);
    return made;
  };

  it("tells owners what matters most without being asked, with the console off on phones", async () => {
    const { alerts, subjects, emailed, sent } = await office();
    await alerts.observe(funds("at_risk"));
    await alerts.observe(funds("blocked"));
    await alerts.observe({ type: "jobs", failed: 14 });
    // Not among the ones an owner starts with.
    await alerts.observe({ type: "queue", oldest: 725 });
    await engineDown(alerts);
    expect(subjects(sam.email)).toEqual(["Funds are running low", "Funds have run out and jobs have stopped", "14 jobs failed in the last hour", "The engine isn't ready"]);
    expect(subjects(rae.email)).toEqual([]);
    expect(sent).toEqual([]);
    expect(emailed[0]!.message.text).toContain("Open Funding: https://video.example.test/console/funding");
  });

  it("tells each person what they chose, and somebody who chose nothing, nothing", async () => {
    const { alerts, emails, subjects } = await office();
    await emails.choose(sam.userId, []);
    await emails.choose(rae.userId, ["jobs_waiting", "funds_low"]);
    await alerts.observe(funds("at_risk"));
    await alerts.observe({ type: "queue", oldest: 725 });
    expect(subjects(sam.email)).toEqual([]);
    expect(subjects(rae.email)).toEqual(["Funds are running low", "The oldest job has waited 12 minutes"]);
  });

  it("says it is over only to those told it began, beside the phones that were", async () => {
    const { alerts, emails, flags, enrol, subjects, to } = await office();
    flags.enabled = true;
    const phone = await enrol(sam, "Sam's iPhone");
    await alerts.observe(funds("at_risk"));
    await emails.choose(rae.userId, ["funds_low"]);
    await alerts.observe(funds("active", 300));
    expect(subjects(sam.email)).toEqual(["Funds are running low", "Funds have been topped up"]);
    expect(subjects(rae.email)).toEqual([]);
    expect(to(phone.pushToken)).toEqual(["Funds are running low", "Funds have been topped up"]);
  });

  it("stops for someone taken off the team, and forgets what they chose", async () => {
    const { alerts, emails, team, subjects } = await office();
    await emails.choose(rae.userId, ["funds_low"]);
    await team.remove(rae.userId);
    await alerts.observe(funds("at_risk"));
    expect(subjects(rae.email)).toEqual([]);
    await team.add(rae, "member", sam.userId);
    expect((await emails.own(rae.userId)).kinds).toEqual([]);
  });

  it("starts someone who becomes an owner with an owner's alerts, unless they had chosen", async () => {
    const { emails, team } = await office();
    await team.setRole(rae.userId, "owner");
    expect((await emails.own(rae.userId)).kinds).toEqual(["engine_not_ready", "jobs_failing", "funds_low"]);
    await emails.choose(rae.userId, ["reports_waiting"]);
    expect((await emails.own(rae.userId)).kinds).toEqual(["reports_waiting"]);
  });

  it("keeps why the last one didn't go, and says nothing is over to someone who never heard", async () => {
    const { alerts, emails, mail, subjects, clock } = await office();
    mail.problem = "the mail server refused the address";
    await alerts.observe(funds("at_risk"));
    expect((await emails.own(sam.userId)).last).toEqual({ at: new Date(clock.now).toISOString(), problem: "the mail server refused the address" });
    mail.problem = null;
    await alerts.observe(funds("active", 300));
    expect(subjects(sam.email)).toEqual(["Funds are running low"]);
  });

  it("sends a test to its own person, once a minute", async () => {
    const { emails, emailed, clock } = await office();
    expect(await emails.test(rae.userId)).toEqual({ sent: true });
    expect(await emails.test(rae.userId)).toEqual({ sent: false, problem: "one was sent in the last minute" });
    // One person's test doesn't use up another's.
    expect(await emails.test(sam.userId)).toEqual({ sent: true });
    clock.now += TEST_EVERY_MS;
    expect(await emails.test(rae.userId)).toEqual({ sent: true });
    expect(emailed.map((entry) => entry.to)).toEqual([rae.email, sam.email, rae.email]);
  });

  it("notices nothing with no mail server and no console on phones, so the first one connected is told", async () => {
    const { alerts, emails, mail, subjects } = await office();
    mail.connected = false;
    expect(await emails.anyone()).toBe(false);
    await alerts.observe(funds("at_risk"));
    expect(await emails.test(sam.userId)).toEqual({ sent: false, problem: "no mail server is connected" });
    mail.connected = true;
    expect(await emails.anyone()).toBe(true);
    await alerts.observe(funds("at_risk"));
    expect(subjects(sam.email)).toEqual(["Funds are running low"]);
  });

  it("keeps no address where a copy of the database would show it", async () => {
    const { alerts, emails } = await office();
    await emails.test(sam.userId);
    await alerts.observe(funds("at_risk"));
    expect(await everythingKept()).not.toContain(sam.email);
  });
});

describe("to a webhook", () => {
  const connected = (problem: string | null = null) => {
    const all = setup();
    all.flags.enabled = false;
    Object.assign(all.receiver, { connected: true, problem });
    return all;
  };
  const LOW = { type: "funds", state: "at_risk", fundedUsd: 100 } as const;

  it("is told of everything until an owner chooses, with nobody on a phone or emailed", async () => {
    const { alerts, webhook, calls, called } = connected();
    await alerts.observe(LOW);
    await alerts.observe({ type: "queue", oldest: 12 * 60 });
    expect(calls[0]!.message).toEqual({ type: "alert", timestamp: expect.any(String), data: { instance: "Livepeer", kind: "funds_low", over: false, title: "Funds are running low", about: expect.stringContaining("Jobs stop when the money runs out."), url: "https://video.example.test/console/funding" } });
    await webhook.choose(SET_IN_ENV, ["reports_waiting"]);
    await alerts.observe({ type: "jobs", failed: 14 });
    expect(called()).toEqual(["Funds are running low", "The oldest job has waited 12 minutes"]);
    expect((await webhook.view(SET_IN_ENV)).last).toEqual({ at: expect.any(String), problem: null, again: false });
  });

  it("is told something is over only if it was told it began", async () => {
    const { alerts, receiver, called, flags } = connected();
    // Phones are told, so it is noticed while no webhook is connected.
    flags.enabled = true;
    receiver.connected = false;
    await alerts.observe(LOW);
    receiver.connected = true;
    await alerts.observe({ type: "funds", state: "active", fundedUsd: 600 });
    expect(called()).toEqual([]);
    await alerts.observe({ ...LOW, fundedUsd: 600 });
    await alerts.observe({ type: "funds", state: "active", fundedUsd: 900 });
    expect(called()).toEqual(["Funds are running low", "Funds have been topped up"]);
  });

  it("is tried again until it answers, as the same call, and by one caller at a time", async () => {
    const { alerts, webhook, receiver, calls, clock } = connected("the receiver answered 503");
    await alerts.observe(LOW);
    expect((await webhook.view(SET_IN_ENV)).last).toMatchObject({ problem: "the receiver answered 503", again: true });
    await webhook.retry();
    expect(calls).toHaveLength(1);
    clock.now += RETRY_AFTER_MS[0]!;
    await Promise.all([webhook.retry(), webhook.retry()]);
    expect(calls).toHaveLength(2);
    receiver.problem = null;
    clock.now += RETRY_AFTER_MS[1]!;
    await webhook.retry();
    expect(new Set(calls.map((call) => call.id)).size).toBe(1);
    expect((await webhook.view(SET_IN_ENV)).last).toMatchObject({ problem: null, again: false });
    clock.now += 24 * 3600_000;
    await webhook.retry();
    expect(calls).toHaveLength(3);
  });

  it("is given up after the last try", async () => {
    const { alerts, webhook, calls, clock } = connected("the receiver couldn't be reached");
    await alerts.observe(LOW);
    for (const wait of [...RETRY_AFTER_MS, 24 * 3600_000]) {
      clock.now += wait;
      await webhook.retry();
    }
    expect(calls).toHaveLength(RETRY_AFTER_MS.length + 1);
    expect((await webhook.view(SET_IN_ENV)).last).toMatchObject({ problem: "the receiver couldn't be reached", again: false });
  });

  it("never says funds are low after saying they were topped up", async () => {
    const { alerts, webhook, receiver, called, clock } = connected("the receiver answered 503");
    await alerts.observe(LOW);
    receiver.problem = null;
    await alerts.observe({ type: "funds", state: "active", fundedUsd: 600 });
    clock.now += 24 * 3600_000;
    await webhook.retry();
    expect(called()).toEqual(["Funds are running low", "Funds have been topped up"]);
  });

  it("is sent a test once a minute, which is not tried again", async () => {
    const { webhook, receiver, calls, clock } = connected("the receiver answered 404");
    expect(await webhook.test(SET_IN_ENV)).toEqual({ sent: false, problem: "the receiver answered 404" });
    expect(await webhook.test(SET_IN_ENV)).toEqual({ sent: false, problem: "one was sent in the last minute" });
    clock.now += 60_000;
    await webhook.retry();
    expect(calls).toHaveLength(1);
    receiver.problem = null;
    expect(await webhook.test(SET_IN_ENV)).toEqual({ sent: true });
    expect(calls[1]!.message).toMatchObject({ type: "test", data: { kind: null } });
  });

  it("goes to every destination, each with its own choice, its own tries and its own ending", async () => {
    const all = connected();
    const { alerts, webhook, receiver, calls, clock } = all;
    const ops = await addDestination({ service: "other", name: "Ops", address: "https://ops.example.com/in" });
    const money = await addDestination({ service: "other", name: "Money", address: "https://money.example.com/in" });
    receiver.ids = [SET_IN_ENV, ops.id, money.id];
    await webhook.choose(SET_IN_ENV, []);
    await webhook.choose(money.id, ["funds_low"]);
    await alerts.observe({ type: "jobs", failed: 14 });
    expect(calls.map(({ to }) => to)).toEqual([ops.id]);
    receiver.problem = "the receiver answered 503";
    await alerts.observe(LOW);
    expect(calls.slice(1).map(({ to }) => to).sort()).toEqual([ops.id, money.id].sort());
    // One that is chosen only now wasn't told funds were low, so it isn't told that they are back.
    await webhook.choose(SET_IN_ENV, ["funds_low"]);
    receiver.problem = null;
    clock.now += RETRY_AFTER_MS[0]!;
    await webhook.retry();
    expect(calls.slice(3).map(({ to }) => to).sort()).toEqual([ops.id, money.id].sort());
    await alerts.observe({ type: "funds", state: "active", fundedUsd: 600 });
    expect(calls.slice(5).map(({ to }) => to).sort()).toEqual([ops.id, money.id].sort());
    expect(await webhook.test(ops.id)).toEqual({ sent: true });
    expect(await webhook.test(money.id)).toEqual({ sent: true });
    expect(await webhook.choose("ald_gone", [])).toBe(false);
    // One removed while an alert was on its way to it leaves nothing behind.
    await removeDestination(ops.id);
    await alerts.observe({ type: "queue", oldest: 12 * 60 });
    expect((await webhook.view(ops.id)).last).toBeNull();
    expect(await webhook.test("ald_gone")).toEqual({ sent: false, problem: "it isn't connected" });
  });
});
