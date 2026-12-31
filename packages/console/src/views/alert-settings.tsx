"use client";

import type { TeamAlertChoice, TeamAlertKind } from "@livepeer/api-client";
import { answered, Badge, Button, Field, Input, Sheet, Switch, cn } from "@livepeer/ui";
import { ChevronRight, Mail, Plus, Smartphone } from "lucide-react";
import { useState, type ComponentType, type FormEvent, type ReactNode } from "react";

import { Copyable } from "../components/copyable";
import { ConsolePage, Panel } from "../components/parts";
import { ServiceMark } from "../components/service-mark";
import { When } from "../components/when";
import type { ConsoleLinkProps } from "../shell/console-shell";
import { useOperatorCan } from "../shell/role";

/** What saving or testing answers with: the alerts as they now are, or why it didn't go through. */
export type EmailAlertsChanged = { ok: true; email: OwnEmail } | { ok: false; error: string; email?: OwnEmail };
export type DestinationsChanged = { ok: true; destinations: TeamDestination[] } | { ok: false; error: string; destinations?: TeamDestination[] };
/** What adding a destination answers with. The signing secret is in it once, for a receiver that checks calls. */
export type DestinationAdded = { ok: true; destinations: TeamDestination[]; id: string; secret: string | null } | { ok: false; error: string };

/** The signed-in operator's own alerts by email. */
export interface OwnEmail {
  /** The address they sign in with. Null when sign-in gives none. */
  address: string | null;
  choices: TeamAlertChoice[];
  /** The last email to them: when it was handed over, or why it couldn't be. */
  last: { at: string; problem: string | null } | null;
}

/** Where the team's alerts can go. Each of the first three gets a message in its own shape. */
export type WebhookService = "slack" | "discord" | "teams" | "other";

/** One place the whole team's alerts go, and what it is told of. */
export interface TeamDestination {
  id: string;
  name: string;
  /** Null when it can't be told. */
  service: WebhookService | null;
  /** All of the address that is shown: the rest can be a secret. */
  host: string | null;
  /** Set where the instance runs, so it isn't removed here. */
  fixed: boolean;
  /** Why it can't be called. Null when it can. */
  problem: string | null;
  choices: TeamAlertChoice[];
  /** The last call: when it was made or last tried, why it didn't arrive, and whether it will be tried again. */
  last: { at: string; problem: string | null; again: boolean } | null;
}

export interface AlertSettingsViewProps {
  email: {
    initial: OwnEmail;
    /** Whether the instance has what it takes to send email. `detail` says what is missing or wrong. */
    connection: { state: "ready" | "none" | "problem"; detail: string };
    choose: (kinds: TeamAlertKind[]) => Promise<EmailAlertsChanged>;
    test: () => Promise<EmailAlertsChanged>;
  };
  team: {
    initial: TeamDestination[];
    choose: (id: string, kinds: TeamAlertKind[]) => Promise<DestinationsChanged>;
    test: (id: string) => Promise<DestinationsChanged>;
    add: (input: { service: WebhookService; name: string; address: string }) => Promise<DestinationAdded>;
    remove: (id: string) => Promise<DestinationsChanged>;
  };
  /** Whether alerts are offered on phones as well, where each phone has its own choices. */
  phones: boolean;
  Link: ComponentType<ConsoleLinkProps>;
}

/** What to set where the instance runs to send email. */
const SMTP: ReadonlyArray<{ name: string; about: string }> = [
  { name: "SMTP_HOST", about: "Your mail service’s server, such as smtp.resend.com" },
  { name: "SMTP_USERNAME", about: "From the mail service" },
  { name: "SMTP_PASSWORD", about: "From the mail service, often an API key" },
  { name: "EMAIL_FROM", about: "The address alerts come from, such as alerts@example.com" },
];

/** Each kind of destination, with where its address comes from and what a team might call one. */
const SERVICES: Readonly<Record<WebhookService, { tab: string; name: string; how: string; example: string; called: string }>> = {
  slack: { tab: "Slack", name: "Slack", how: "In your Slack app’s settings, open Incoming Webhooks, add one for a channel and copy its URL.", example: "https://hooks.slack.com/services/…", called: "#ops" },
  discord: { tab: "Discord", name: "Discord", how: "In the channel’s settings, open Integrations, then Webhooks. Make one and copy its URL.", example: "https://discord.com/api/webhooks/…", called: "#ops" },
  teams: { tab: "Teams", name: "Microsoft Teams", how: "In Teams, open Workflows and choose “Send webhook alerts to a channel”. Save it and copy its URL.", example: "https://…", called: "Operations" },
  other: { tab: "Webhook", name: "Webhook", how: "Any server that takes JSON, such as a pager or your own script. Each call is signed, and you get the secret to check it with.", example: "https://alerts.example.com/livepeer", called: "Pager" },
};
const KINDS = Object.keys(SERVICES) as WebhookService[];

const FAILED = "That didn’t go through. Try again.";
type Said = { error: boolean; words: string } | null;

/** How much of what there is to tell a place is told of. */
function told(choices: TeamAlertChoice[]): string {
  const on = choices.filter((choice) => choice.on).length;
  return on === choices.length ? "All alerts" : on === 0 ? "No alerts" : `${on} of ${choices.length} alerts`;
}

/** One place alerts go: its picture, what it is, and what is sent there. It opens where that is chosen. */
function Place({ mark, name, wrong = false, children, onOpen }: { mark: ReactNode; name: string; wrong?: boolean; children: ReactNode; onOpen?: (() => void) | undefined }) {
  const inside = (
    <>
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground [&_svg]:size-[18px]">{mark}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[13px] font-medium"><span className="truncate">{name}</span>{wrong ? <Badge tone="warn">Not working</Badge> : null}</span>
        <span className="mt-0.5 block text-[12px] leading-4 text-muted-foreground [overflow-wrap:anywhere]">{children}</span>
      </span>
      {onOpen ? <ChevronRight aria-hidden className="size-4 shrink-0 text-subtle-foreground" /> : null}
    </>
  );
  const row = "flex w-full items-center gap-3 px-4 py-3 text-left";
  return (
    <li>
      {onOpen ? <button type="button" onClick={onOpen} className={cn(row, "outline-none transition-colors duration-150 hover:bg-hover focus-visible:bg-hover")}>{inside}</button> : <div className={row}>{inside}</div>}
    </li>
  );
}

const LIST = "divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-card";

/** How the last one went, in a few words. */
function Last({ last }: { last: { at: string; problem: string | null; again?: boolean } | null }) {
  if (!last) return null;
  return last.problem ? <span className="text-destructive"> · Last one failed <When at={last.at} />: {last.problem}.{last.again ? " It will be tried again." : ""}</span> : <> · Last sent <When at={last.at} /></>;
}

/** Which alerts one place is sent, each with a switch. */
function Choices({ choices, disabled, flip }: { choices: TeamAlertChoice[]; disabled: boolean; flip: (kind: TeamAlertKind, on: boolean) => void }) {
  return (
    <ul className="divide-y divide-hairline">
      {choices.map(({ kind, label, on }) => (
        <li key={kind} className="flex min-h-12 items-center justify-between gap-4 text-[13px] font-medium">
          {label}
          <Switch checked={on} disabled={disabled} onCheckedChange={(next) => flip(kind, next)} aria-label={label} />
        </li>
      ))}
    </ul>
  );
}

/** Adds a place for the whole team's alerts. */
function AddForm({ busy, error, add }: { busy: boolean; error: string | null; add: (input: { service: WebhookService; name: string; address: string }) => void }) {
  const [service, setService] = useState<WebhookService>("slack");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const { how, example, called } = SERVICES[service];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add({ service, name, address });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Where alerts go" className="grid grid-cols-4 gap-2">
        {KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={kind === service}
            onClick={() => setService(kind)}
            className={cn("flex flex-col items-center gap-2 rounded-field border py-3 text-[12px] font-medium outline-none transition-colors duration-150 focus-visible:border-foreground", kind === service ? "border-foreground bg-hover" : "border-hairline text-muted-foreground hover:bg-hover hover:text-foreground")}
          >
            <ServiceMark service={kind} className="size-6" />
            {SERVICES[kind].tab}
          </button>
        ))}
      </div>
      <p className="min-h-[40px] text-caption text-muted-foreground">{how}</p>
      <Field label="Address" hint="Kept encrypted. Only the first part is shown afterwards.">
        <Input value={address} onChange={(event) => setAddress(event.target.value)} type="url" inputMode="url" placeholder={example} maxLength={2000} autoComplete="off" required />
      </Field>
      <Field label="Name" hint="Such as the channel, so the team can tell it apart.">
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder={called} maxLength={40} autoComplete="off" required />
      </Field>
      {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
      <Button type="submit" variant="primary" disabled={busy || address.trim() === "" || name.trim() === ""}>{busy ? "Adding…" : service === "other" ? "Add destination" : "Add and send a test"}</Button>
    </form>
  );
}

/** What the people who run the instance are told when they aren't looking: each place alerts go, and what is sent there. */
export function AlertSettingsView({ email, team, phones, Link }: AlertSettingsViewProps) {
  const owner = useOperatorCan()("change_settings");
  const [mine, setMine] = useState(email.initial);
  const [destinations, setDestinations] = useState(team.initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const [sheet, setSheet] = useState<"email" | "add" | "destination" | "remove" | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);

  const { address } = mine;
  const emailReady = email.connection.state === "ready";
  const opened = destinations.find(({ id }) => id === openId) ?? null;

  const open = (next: typeof sheet, id: string | null = null) => {
    setSaid(null);
    setSheet(next);
    // What it was about stays while the sheet leaves.
    if (next) setOpenId(id);
  };
  /** Makes one change at a time. Whatever it answers with is shown, also when it didn't go through. */
  const run = async <T extends { ok: true } | { ok: false; error: string }>(what: string, change: () => Promise<T>, take: (result: T) => void): Promise<Said> => {
    setBusy(what);
    setSaid(null);
    const result = await answered(change()).catch(() => null);
    if (result) take(result);
    setBusy(null);
    return !result ? { error: true, words: FAILED } : result.ok ? null : { error: true, words: result.error };
  };
  const takeMine = (result: EmailAlertsChanged) => result.email && setMine(result.email);
  const takeTeam = (result: DestinationsChanged) => result.destinations && setDestinations(result.destinations);

  const flipped = (choices: TeamAlertChoice[], kind: TeamAlertKind, on: boolean) => choices.map((choice) => (choice.kind === kind ? { ...choice, on } : choice));
  const chosen = (choices: TeamAlertChoice[]) => choices.filter(({ on }) => on).map(({ kind }) => kind);
  /** A switch moves at once, and is put back if that isn't kept. */
  const flipMine = async (kind: TeamAlertKind, on: boolean) => {
    const choices = flipped(mine.choices, kind, on);
    setMine({ ...mine, choices });
    const problem = await run("choose", () => email.choose(chosen(choices)), takeMine);
    if (problem) setMine(mine);
    setSaid(problem);
  };
  const flipTeam = async (to: TeamDestination, kind: TeamAlertKind, on: boolean) => {
    const choices = flipped(to.choices, kind, on);
    setDestinations(destinations.map((each) => (each.id === to.id ? { ...each, choices } : each)));
    const problem = await run("choose", () => team.choose(to.id, chosen(choices)), takeTeam);
    // Only this choice is put back: the answer may say that another owner has changed the list.
    if (problem) setDestinations((now) => now.map((each) => (each.id === to.id ? { ...each, choices: to.choices } : each)));
    setSaid(problem);
  };

  const testEmail = async () => setSaid((await run("test", email.test, takeMine)) ?? { error: false, words: `Sent to ${address}. If it doesn’t arrive, look in spam.` });
  const testTeam = async (to: TeamDestination) => setSaid((await run("test", () => team.test(to.id), takeTeam)) ?? { error: false, words: `A test was sent to ${to.name}.` });
  const add = async (input: { service: WebhookService; name: string; address: string }) => {
    let key: string | null = null;
    const problem = await run("add", () => team.add(input), (result) => {
      if (!result.ok) return;
      setDestinations(result.destinations);
      setOpenId(result.id);
      key = result.secret;
    });
    if (problem) return setSaid(problem);
    // What it is told of is the next thing to choose. A signing secret is shown once, so it comes first.
    setSecret(key);
    setSheet(key ? null : "destination");
    setSaid(key ? null : { error: false, words: `Added, and a test was sent to ${input.name.trim()}.` });
  };
  const remove = async (id: string) => {
    const problem = await run("remove", () => team.remove(id), takeTeam);
    if (problem) return setSaid(problem);
    setSheet(null);
  };

  const words = <p role={said?.error ? "alert" : "status"} className={cn("min-h-5 text-caption", said?.error ? "text-destructive" : "text-muted-foreground")}>{said?.words}</p>;
  const testing = busy === "test" ? "Sending…" : "Send a test";

  return (
    <ConsolePage title="Alert settings" description="Where alerts go when you aren’t looking, and which ones." actions={<Button asChild size="sm"><Link href="/console/alerts">All alerts</Link></Button>}>
      <div className="max-w-[1040px]">
        <Panel title="Only you" description="Everyone on the team chooses their own.">
          <ul className={LIST}>
            <Place mark={<Mail strokeWidth={1.75} />} name="Email" wrong={email.connection.state === "problem"} onOpen={address ? () => open("email") : undefined}>
              {!address ? "Your sign-in gives no email address, so there is nowhere to send these." : !emailReady ? "Not set up, so nobody is emailed yet." : <>{address} · {told(mine.choices)}<Last last={mine.last?.problem ? mine.last : null} /></>}
            </Place>
            {phones ? <Place mark={<Smartphone strokeWidth={1.75} />} name="Your phone">Chosen on each phone, in the app under More, then Alerts.</Place> : null}
          </ul>
        </Panel>

        <Panel
          title="The whole team"
          description={owner ? "Shared places, each with its own alerts." : "Shared places. An owner chooses what each gets."}
          actions={owner && destinations.length > 0 ? <Button size="sm" className="shrink-0" onClick={() => open("add")}><Plus />Add destination</Button> : undefined}
        >
          {destinations.length > 0 ? (
            <ul className={LIST}>
              {destinations.map((to) => (
                <Place key={to.id} mark={<ServiceMark service={to.service} />} name={to.name} wrong={to.problem !== null} onOpen={() => open("destination", to.id)}>
                  {to.problem ? `${to.problem}.` : <>{to.service && SERVICES[to.service].name !== to.name ? `${SERVICES[to.service].name} · ` : ""}{told(to.choices)}<Last last={to.last?.problem ? to.last : null} /></>}
                </Place>
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center gap-4 rounded-card border border-hairline bg-card px-4 py-8 text-center">
              <div aria-hidden className="flex items-center gap-4">{KINDS.map((kind) => <ServiceMark key={kind} service={kind} className="size-6 text-muted-foreground" />)}</div>
              <p className="text-caption text-muted-foreground">{owner ? "Send alerts where the team already talks." : "Nothing yet. An owner can add Slack, Discord, Teams or a webhook."}</p>
              {owner ? <Button size="sm" onClick={() => open("add")}><Plus />Add destination</Button> : null}
            </div>
          )}
        </Panel>
      </div>

      <Sheet open={sheet === "email"} onOpenChange={(value) => !value && open(null)} title={emailReady ? "Email" : "Set up email"} description={emailReady ? `What is sent to ${address}.` : "Any mail service with SMTP works, such as Resend, Postmark or your company’s own. Set these where the instance runs, then restart it."}>
        {emailReady ? (
          <div className="flex flex-col gap-3">
            <Choices choices={mine.choices} disabled={busy !== null} flip={(kind, on) => void flipMine(kind, on)} />
            {words}
            <Button disabled={busy !== null} onClick={() => void testEmail()}>{testing}</Button>
          </div>
        ) : (
          <>
            {email.connection.state === "problem" ? <p className="mb-4 text-caption text-destructive">Set up wrongly: {email.connection.detail}.</p> : null}
            <dl className="flex flex-col gap-3">
              {SMTP.map(({ name, about }) => (
                <div key={name}>
                  <dt className="font-mono text-[12px]">{name}</dt>
                  <dd className="mt-0.5 text-caption text-muted-foreground">{about}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </Sheet>

      <Sheet open={sheet === "add"} onOpenChange={(value) => !value && open(null)} title="Add a destination" description="Alerts for the whole team go there as well.">
        {sheet === "add" ? <AddForm busy={busy === "add"} error={said?.error ? said.words : null} add={(input) => void add(input)} /> : null}
      </Sheet>

      <Sheet
        open={opened !== null && (sheet === "destination" || sheet === "remove")}
        onOpenChange={(value) => !value && open(null)}
        title={sheet === "remove" ? `Remove ${opened?.name}?` : (opened?.name ?? "")}
        description={sheet === "remove" ? "Alerts stop going there, and its address is forgotten." : opened?.problem ? undefined : `${opened?.service && opened.service !== "other" ? `What is sent to this ${SERVICES[opened.service].name} channel.` : `What is sent to ${opened?.host}.`}${opened?.fixed ? " Set where the instance runs." : ""}`}
      >
        {!opened ? null : sheet === "remove" ? (
          <div className="flex flex-col gap-3">
            {said?.error ? words : null}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => open("destination", opened.id)}>Keep it</Button>
              <Button variant="destructive" className="flex-1" disabled={busy !== null} onClick={() => void remove(opened.id)}>{busy === "remove" ? "Removing…" : "Remove"}</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {opened.problem ? <p className="text-caption text-destructive">{opened.problem}. {opened.fixed ? "Put it right where the instance runs." : "Remove it and add it again."}</p> : <Choices choices={opened.choices} disabled={busy !== null || !owner} flip={(kind, on) => void flipTeam(opened, kind, on)} />}
            {opened.problem && !said ? null : words}
            {owner ? (
              <div className="flex gap-2">
                {opened.fixed ? null : <Button variant="ghost" className="flex-1 text-destructive hover:text-destructive" disabled={busy !== null} onClick={() => open("remove", opened.id)}>Remove</Button>}
                {opened.problem ? null : <Button className="flex-1" disabled={busy !== null} onClick={() => void testTeam(opened)}>{testing}</Button>}
              </div>
            ) : null}
          </div>
        )}
      </Sheet>

      <Sheet open={secret !== null} onOpenChange={(value) => !value && setSecret(null)} title="Copy the signing secret now" description="It’s shown once. Your server checks each call with it.">
        {secret ? (
          <div className="flex flex-col gap-4">
            <Copyable label="Signing secret" value={secret} />
            <p className="text-caption text-muted-foreground">Calls are signed the Standard Webhooks way, so its libraries can check them. Once your server has the secret, open the destination and send a test.</p>
            <Button variant="primary" onClick={() => setSecret(null)}>Done</Button>
          </div>
        ) : null}
      </Sheet>
    </ConsolePage>
  );
}
