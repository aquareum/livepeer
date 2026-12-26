"use client";

import type { TeamAlertChoice, TeamAlertKind } from "@livepeer/api-client";
import { Badge, Button, Switch } from "@livepeer/ui";
import { useState, type ComponentType, type ReactNode } from "react";

import { ConsolePage, Panel } from "../components/parts";
import { When } from "../components/when";
import type { ConsoleLinkProps } from "../shell/console-shell";
import { useOperatorCan } from "../shell/role";

/** What saving or testing answers with: the alerts as they now are, or why it didn't go through. */
export type EmailAlertsChanged = { ok: true; email: OwnEmail } | { ok: false; error: string; email?: OwnEmail };
export type WebhookChanged = { ok: true; webhook: WebhookState } | { ok: false; error: string; webhook?: WebhookState };

/** The signed-in operator's own alerts by email. */
export interface OwnEmail {
  /** The address they sign in with. Null when sign-in gives none. */
  address: string | null;
  choices: TeamAlertChoice[];
  /** The last email to them: when it was handed over, or why it couldn't be. */
  last: { at: string; problem: string | null } | null;
}

/** What the instance's webhook is told of. */
export interface WebhookState {
  choices: TeamAlertChoice[];
  /** The last call: when it was made or last tried, why it didn't arrive, and whether it will be tried again. */
  last: { at: string; problem: string | null; again: boolean } | null;
}

/** Whether the instance has what it takes to send this way. `detail` says what is missing or wrong. */
interface Connection {
  state: "ready" | "none" | "problem";
  detail: string;
}

interface Channel<State, Changed> {
  initial: State;
  connection: Connection;
  choose: (kinds: TeamAlertKind[]) => Promise<Changed>;
  test: () => Promise<Changed>;
}

export interface AlertSettingsViewProps {
  email: Channel<OwnEmail, EmailAlertsChanged>;
  webhook: Channel<WebhookState, WebhookChanged> & { /** Who receives the calls: Slack, or a host. */ to: string | null };
  /** Whether alerts are offered on phones as well, where each phone has its own choices. */
  phones: boolean;
  Link: ComponentType<ConsoleLinkProps>;
}

/** What to set where the instance runs, with a note on each. */
type Settings = ReadonlyArray<{ name: string; about: string }>;

const SMTP: Settings = [
  { name: "SMTP_HOST", about: "your mail service's server, such as smtp.resend.com" },
  { name: "SMTP_USERNAME", about: "from the mail service" },
  { name: "SMTP_PASSWORD", about: "from the mail service, often an API key" },
  { name: "EMAIL_FROM", about: "the address alerts come from, such as alerts@example.com" },
];

const WEBHOOK: Settings = [
  { name: "ALERT_WEBHOOK_URL", about: "the address to call, such as a Slack incoming webhook" },
  { name: "ALERT_WEBHOOK_SECRET", about: "signs each call. Slack doesn't need it" },
];

/** How to connect a way of sending, for whoever runs the instance. Gone once it is connected. */
function Connect({ connection, title, settings, children }: { connection: Connection; title: string; settings: Settings; children: ReactNode }) {
  return (
    <div role="status" className="mb-3 rounded-card border border-hairline bg-card px-4 py-3 text-[13px]">
      <p className="flex items-center gap-2 font-medium">
        {connection.state === "problem" ? <Badge tone="warn">Not working</Badge> : null}
        {connection.state === "problem" ? `Set up wrongly: ${connection.detail}.` : title}
      </p>
      <p className="mt-1 text-muted-foreground">{children} Set these where the instance runs, then restart it.</p>
      <dl className="mt-3 flex flex-col gap-2 sm:gap-1.5">
        {settings.map(({ name, about }) => (
          <div key={name} className="flex flex-col gap-x-4 sm:flex-row">
            <dt className="w-[168px] shrink-0 font-mono text-[12px] leading-5">{name}</dt>
            <dd className="text-[12px] leading-5 text-muted-foreground">{about}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * What one way of sending is told of: its state, and changing it. A switch moves at once and is put back if
 * it isn't kept; what a change or a test came to is said in one line until the next.
 */
function useChannel<State extends { choices: TeamAlertChoice[] }, Changed extends { ok: true } | { ok: false; error: string }>({ initial, choose, test }: Channel<State, Changed>, stateIn: (changed: Changed) => State | undefined) {
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState<"choose" | "test" | null>(null);
  const [said, setSaid] = useState<{ error: boolean; words: string } | null>(null);

  const run = async (what: "choose" | "test", change: Promise<Changed>, done: string | null) => {
    setBusy(what);
    setSaid(null);
    const result = await change.catch(() => null);
    setSaid(!result ? { error: true, words: "That didn't go through. Try again." } : !result.ok ? { error: true, words: result.error } : done ? { error: false, words: done } : null);
    setBusy(null);
    setState((result && stateIn(result)) ?? state);
  };
  const flip = (kind: TeamAlertKind, on: boolean) => {
    const choices = state.choices.map((choice) => (choice.kind === kind ? { ...choice, on } : choice));
    setState({ ...state, choices });
    void run("choose", choose(choices.filter((choice) => choice.on).map((choice) => choice.kind)), null);
  };
  return { state, busy, said, flip, sendTest: (done: string) => void run("test", test(), done) };
}

function Choices({ choices, disabled, by, flip }: { choices: TeamAlertChoice[]; disabled: boolean; /** Tells the two lists' switches apart for a screen reader. */ by: string; flip: (kind: TeamAlertKind, on: boolean) => void }) {
  return (
    <ul className="divide-y divide-hairline rounded-card border border-hairline bg-card">
      {choices.map((choice) => (
        <li key={choice.kind} className="flex min-h-[48px] items-center justify-between gap-4 px-4 py-2">
          <span className="text-[13px] font-medium">{choice.label}</span>
          <Switch checked={choice.on} disabled={disabled} onCheckedChange={(on) => flip(choice.kind, on)} aria-label={`${choice.label}, ${by}`} />
        </li>
      ))}
    </ul>
  );
}

/** One line under a list: what just happened, or else how the last one went. */
function Said({ said, children }: { said: { error: boolean; words: string } | null; children: ReactNode }) {
  return <p role="status" className={`mt-2 min-h-5 text-[12px] ${said?.error ? "text-destructive" : "text-muted-foreground"}`}>{said ? said.words : children}</p>;
}

const TestButton = ({ busy, disabled, send }: { busy: string | null; disabled: boolean; send: () => void }) => (
  <Button size="sm" className="shrink-0" disabled={disabled || busy !== null} onClick={send}>{busy === "test" ? "Sending…" : "Send a test"}</Button>
);

function ByEmail({ email }: Pick<AlertSettingsViewProps, "email">) {
  const { state, busy, said, flip, sendTest } = useChannel(email, (changed) => changed.email);
  const { address, choices, last } = state;
  const ready = email.connection.state === "ready";
  return (
    <Panel
      title="By email"
      description={address ? `To ${address}, the address you sign in with. Everyone on the team chooses their own.` : "Your sign-in gives no email address, so there is nowhere to send these."}
      actions={<TestButton busy={busy} disabled={!ready || address === null} send={() => sendTest(`Sent to ${address}. If it doesn't arrive, look in spam.`)} />}
    >
      {ready ? null : <Connect connection={email.connection} title="Email isn't connected, so nobody is emailed yet." settings={SMTP}>Any mail service with SMTP works, such as Resend, Postmark or your company&rsquo;s own.</Connect>}
      <Choices choices={choices} by="by email" disabled={busy !== null || address === null} flip={flip} />
      <Said said={said}>
        {!last ? "Nothing has been sent to you yet." : last.problem ? <span className="text-destructive">The last one, <When at={last.at} />, didn&rsquo;t go: {last.problem}.</span> : <>Last sent <When at={last.at} />.</>}
      </Said>
    </Panel>
  );
}

function ToWebhook({ webhook }: Pick<AlertSettingsViewProps, "webhook">) {
  const { state, busy, said, flip, sendTest } = useChannel(webhook, (changed) => changed.webhook);
  const mayChange = useOperatorCan()("change_settings");
  const { choices, last } = state;
  const { connection } = webhook;
  const ready = connection.state === "ready";
  return (
    <Panel
      title="To a webhook"
      description={`${webhook.to ? `Goes to ${webhook.to}.` : "For Slack, a pager or a script of your own."} One for the whole team${mayChange ? "" : ", which an owner can change"}.`}
      actions={ready && mayChange ? <TestButton busy={busy} disabled={false} send={() => sendTest("The test arrived.")} /> : null}
    >
      {ready ? (
        <>
          <Choices choices={choices} by="to the webhook" disabled={busy !== null || !mayChange} flip={flip} />
          <Said said={said}>
            {!last ? "Nothing has been sent yet." : last.problem ? <span className="text-destructive">The last one, <When at={last.at} />, didn&rsquo;t arrive: {last.problem}.{last.again ? " It will be tried again." : ""}</span> : <>Last sent <When at={last.at} />.</>}
          </Said>
        </>
      ) : (
        <Connect connection={connection} title="No webhook is connected." settings={WEBHOOK}>It is called when something needs you, and tried again if it doesn&rsquo;t answer.</Connect>
      )}
    </Panel>
  );
}

/** What the people who run the instance are told when they aren't looking, and how. */
export function AlertSettingsView({ email, webhook, phones, Link }: AlertSettingsViewProps) {
  return (
    <ConsolePage title="Alert settings" description="What you're told when you aren't looking, and how." actions={<Button asChild size="sm"><Link href="/console/alerts">All alerts</Link></Button>}>
      <div className="max-w-[720px]">
        <ByEmail email={email} />
        {phones ? (
          <Panel title="On your phone">
            <p className="text-[13px] text-muted-foreground">Each phone has its own choices, in the app under More, then Alerts.</p>
          </Panel>
        ) : null}
        <ToWebhook webhook={webhook} />
      </div>
    </ConsolePage>
  );
}
