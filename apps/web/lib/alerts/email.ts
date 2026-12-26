import "server-only";

import type { OperatorRole, TeamAlertKind, TeamOperator } from "@livepeer/api-client";

import { isAddress } from "../email/settings";
import type { EmailMessage, EmailSender } from "../email/types";
import type { PostedFinding } from "../public-api/operations";
import type { Alert } from "./decide";
import { alertEmail, findingEmail, testEmail, type ConsoleBase } from "./email-compose";

/** What an owner is emailed until they choose for themselves: what stops everyone's jobs, or is about to. What an agent found waits on Alerts, so an inbox isn't where it piles up. */
export const OWNER_DEFAULTS: readonly TeamAlertKind[] = ["engine_not_ready", "jobs_failing", "funds_low"];
/** A person can ask for one test in this long. */
export const TEST_EVERY_MS = 60_000;

/** What is kept about emailing one person. */
export interface EmailChoice {
  /** Null until they choose. */
  kinds: string[] | null;
  /** When the last email was handed over, or couldn't be, and what went wrong. */
  at: string | null;
  problem: string | null;
}

/** Where each person's choices are kept: beside their place on the team, so leaving the team forgets them. */
export interface EmailChoiceStore {
  all(): Promise<Map<string, EmailChoice>>;
  choose(userId: string, kinds: TeamAlertKind[]): Promise<void>;
  noted(userId: string, at: number, problem: string | null): Promise<void>;
  /** True for the one caller that may send a test now. */
  claimTest(userId: string, now: number, every: number): Promise<boolean>;
}

export interface EmailAlertsDependencies {
  store: EmailChoiceStore;
  /** The people who run the instance, with the address each signs in with. */
  team: () => Promise<Array<Pick<TeamOperator, "user_id" | "email" | "role">>>;
  /** Null while no mail server is connected. */
  sender: () => EmailSender | null;
  name: () => Promise<string>;
  base: () => Promise<ConsoleBase>;
  now?: () => number;
}

/** One person's email alerts, as the console's Alerts page shows them. */
export interface OwnEmailAlerts {
  /** The address they sign in with. Null when sign-in gives none, and then nothing can be sent. */
  address: string | null;
  kinds: TeamAlertKind[];
  last: { at: string; problem: string | null } | null;
}

export interface EmailAlerts {
  /** Whether a mail server is connected. */
  on(): boolean;
  /** Whether it is, and someone would be emailed something. */
  anyone(): Promise<boolean>;
  /** Emails an alert to whoever chose it, or its end to those `told` of it. Answers with who was reached, as `told` names them. */
  deliver(alert: Alert, told: readonly string[]): Promise<string[]>;
  /** Emails what an agent on the team found to whoever chose to be told. */
  deliverFinding(finding: PostedFinding): Promise<void>;
  own(userId: string): Promise<OwnEmailAlerts>;
  choose(userId: string, kinds: TeamAlertKind[]): Promise<void>;
  /** Sends the person a test. A problem is why it didn't go. */
  test(userId: string): Promise<{ sent: true } | { sent: false; problem: string }>;
}

/** How someone emailed is named among those told of an alert, beside phones' sessions. */
const toldAs = (userId: string): string => `email:${userId}`;

const defaultsFor = (role: OperatorRole): readonly TeamAlertKind[] => (role === "owner" ? OWNER_DEFAULTS : []);

/**
 * The instance's alerts by email. An address is read from the person's place on the team at the moment of
 * sending, so it is the one they last signed in with, and someone taken off the team is sent nothing more.
 */
export function emailAlerts({ store, team, sender, name, base, now = Date.now }: EmailAlertsDependencies): EmailAlerts {
  const people = async () => {
    const [members, choices] = await Promise.all([team(), store.all()]);
    return members.map((member) => {
      const choice = choices.get(member.user_id);
      return {
        userId: member.user_id,
        address: isAddress(member.email) ? member.email : null,
        kinds: (choice?.kinds ?? [...defaultsFor(member.role)]) as TeamAlertKind[],
        last: choice?.at ? { at: choice.at, problem: choice.problem } : null,
      };
    });
  };

  const send = async (through: EmailSender, person: { userId: string; address: string }, message: EmailMessage) => {
    const result = await through.send(person.address, message).catch(() => ({ sent: false as const, problem: "the mail server couldn't be reached" }));
    await store.noted(person.userId, now(), result.sent ? null : result.problem);
    return result;
  };

  return {
    on: () => sender() !== null,

    async anyone() {
      return sender() !== null && (await people()).some((person) => person.address !== null && person.kinds.length > 0);
    },

    async deliver(alert, told) {
      const through = sender();
      const message = through && alertEmail(await name(), await base(), alert);
      if (!message) return [];
      const kind = alert.kind;
      const reached = (await people())
        .filter((person) => person.kinds.some((chosen) => chosen === kind) && (!alert.over || told.includes(toldAs(person.userId))))
        .map(async ({ userId, address }) => (address && (await send(through, { userId, address }, message)).sent ? toldAs(userId) : null));
      return (await Promise.all(reached)).filter((id): id is string => id !== null);
    },

    async deliverFinding(finding) {
      const through = sender();
      if (!through) return;
      const message = findingEmail(await name(), await base(), finding);
      await Promise.all((await people()).map(async ({ userId, address, kinds }) => (address && kinds.includes("agent_finding") ? send(through, { userId, address }, message) : null)));
    },

    async own(userId) {
      const person = (await people()).find((entry) => entry.userId === userId);
      return { address: person?.address ?? null, kinds: person?.kinds ?? [], last: person?.last ?? null };
    },

    choose: (userId, kinds) => store.choose(userId, kinds),

    async test(userId) {
      const through = sender();
      if (!through) return { sent: false, problem: "no mail server is connected" };
      const { address } = await this.own(userId);
      if (!address) return { sent: false, problem: "your sign-in gives no email address" };
      if (!(await store.claimTest(userId, now(), TEST_EVERY_MS))) return { sent: false, problem: "one was sent in the last minute" };
      return send(through, { userId, address }, testEmail(await name(), await base()));
    },
  };
}
