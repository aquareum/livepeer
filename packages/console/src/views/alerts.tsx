"use client";

import type { OperatorAlertChoice, OperatorAlertKind } from "@livepeer/api-client";
import { Badge, Button, Switch } from "@livepeer/ui";
import { useState } from "react";

import { ConsolePage, Panel } from "../components/parts";
import { When } from "../components/when";

/** What saving or testing answers with: the person's alerts as they now are, or why it didn't go through. */
export type EmailAlertsChanged = { ok: true; email: OwnEmail } | { ok: false; error: string; email?: OwnEmail };

/** The signed-in operator's own alerts by email. */
export interface OwnEmail {
  /** The address they sign in with. Null when sign-in gives none. */
  address: string | null;
  choices: OperatorAlertChoice[];
  /** The last email to them: when it was handed over, or why it couldn't be. */
  last: { at: string; problem: string | null } | null;
}

export interface AlertsViewProps {
  email: OwnEmail;
  /** Whether the instance can send email. `detail` is what is missing or wrong. */
  connection: { state: "ready" | "none" | "problem"; detail: string };
  /** Whether alerts are offered on phones as well, where each phone has its own choices. */
  phones: boolean;
  choose: (kinds: OperatorAlertKind[]) => Promise<EmailAlertsChanged>;
  test: () => Promise<EmailAlertsChanged>;
}

/** What to set where the instance runs, with a note on each. */
const SMTP: ReadonlyArray<{ name: string; about: string }> = [
  { name: "SMTP_HOST", about: "your mail service's server, such as smtp.resend.com" },
  { name: "SMTP_USERNAME", about: "from the mail service" },
  { name: "SMTP_PASSWORD", about: "from the mail service, often an API key" },
  { name: "EMAIL_FROM", about: "the address alerts come from, such as alerts@example.com" },
];

/** How to connect a mail server, for whoever runs the instance. Gone once one is connected. */
function Connect({ connection }: { connection: AlertsViewProps["connection"] }) {
  return (
    <div role="status" className="mb-6 rounded-card border border-hairline bg-card px-4 py-3 text-[13px]">
      <p className="flex items-center gap-2 font-medium">
        {connection.state === "problem" ? <Badge tone="warn">Not working</Badge> : null}
        {connection.state === "problem" ? `Email is set up wrongly: ${connection.detail}.` : "Email isn't connected, so nobody is emailed yet."}
      </p>
      <p className="mt-1 text-muted-foreground">Any mail service with SMTP works, such as Resend, Postmark or your company&rsquo;s own. Set these where the instance runs, then restart it.</p>
      <dl className="mt-3 flex flex-col gap-2 sm:gap-1.5">
        {SMTP.map(({ name, about }) => (
          <div key={name} className="flex flex-col gap-x-4 sm:flex-row">
            <dt className="w-[132px] shrink-0 font-mono text-[12px] leading-5">{name}</dt>
            <dd className="text-[12px] leading-5 text-muted-foreground">{about}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** What the signed-in operator is told when they aren't looking, and how. Each person chooses their own. */
export function AlertsView({ email: initial, connection, phones, choose, test }: AlertsViewProps) {
  const [email, setEmail] = useState(initial);
  const [busy, setBusy] = useState<"choose" | "test" | null>(null);
  const [said, setSaid] = useState<{ error: boolean; words: string } | null>(null);
  const sends = connection.state === "ready" && email.address !== null;

  /** Runs a change and says how it went. Answers with the person's alerts as they now are, if it says. */
  const run = async (what: "choose" | "test", change: Promise<EmailAlertsChanged>, done: string | null): Promise<OwnEmail | undefined> => {
    setBusy(what);
    setSaid(null);
    const result = await change.catch((): EmailAlertsChanged => ({ ok: false, error: "That didn't go through. Try again." }));
    setSaid(!result.ok ? { error: true, words: result.error } : done ? { error: false, words: done } : null);
    setBusy(null);
    return result.email;
  };

  const flip = async (kind: OperatorAlertKind, on: boolean) => {
    const choices = email.choices.map((choice) => (choice.kind === kind ? { ...choice, on } : choice));
    // Shown at once, and put back if it isn't kept.
    setEmail({ ...email, choices });
    setEmail((await run("choose", choose(choices.filter((choice) => choice.on).map((choice) => choice.kind)), null)) ?? email);
  };

  const sendTest = async () => setEmail((await run("test", test(), `Sent to ${email.address}. If it doesn't arrive, look in spam.`)) ?? email);

  return (
    <ConsolePage title="Alerts" description="What you're told when something needs you. Each person on the team chooses their own.">
      <div className="max-w-[720px]">
        {connection.state === "ready" ? null : <Connect connection={connection} />}
        <Panel
          title="By email"
          description={email.address ? `To ${email.address}, the address you sign in with.` : "Your sign-in gives no email address, so there is nowhere to send these."}
          actions={<Button size="sm" className="shrink-0" disabled={!sends || busy !== null} onClick={() => void sendTest()}>{busy === "test" ? "Sending…" : "Send a test"}</Button>}
        >
          <ul className="divide-y divide-hairline rounded-card border border-hairline bg-card">
            {email.choices.map((choice) => (
              <li key={choice.kind} className="flex min-h-[48px] items-center justify-between gap-4 px-4 py-2">
                <span className="text-[13px] font-medium">{choice.label}</span>
                <Switch checked={choice.on} disabled={busy !== null || email.address === null} onCheckedChange={(on) => void flip(choice.kind, on)} aria-label={choice.label} />
              </li>
            ))}
          </ul>
          <p role="status" className={`mt-2 min-h-5 text-[12px] ${said?.error ? "text-destructive" : "text-muted-foreground"}`}>
            {said ? said.words : !email.last ? "Nothing has been sent to you yet." : email.last.problem ? <span className="text-destructive">The last one, <When at={email.last.at} />, didn&rsquo;t go: {email.last.problem}.</span> : <>Last sent <When at={email.last.at} />.</>}
          </p>
        </Panel>
        {phones ? (
          <Panel title="On your phone">
            <p className="text-[13px] text-muted-foreground">Each phone has its own choices, in the app under More, then Alerts.</p>
          </Panel>
        ) : null}
      </div>
    </ConsolePage>
  );
}
