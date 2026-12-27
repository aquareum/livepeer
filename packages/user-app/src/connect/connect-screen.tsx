"use client";

import type { ConnectedAgent } from "@livepeer/api-client/types";
import { Button, Card, Segmented, Sheet } from "@livepeer/ui";
import { ArrowUpRight } from "lucide-react";
import { useState, type FormEvent } from "react";

import { CodeBlock } from "../developers/code-block";
import { useMoney, type Money } from "../shell/money";
import { AgentMark } from "./agent-mark";
import { agentSetups, onTheInternet } from "./setups";
import { AgentLimitFields, typedLimits, type TypedLimits } from "./limit-fields";
import { SKILL_PATH, setupLine } from "./skill";

export interface ConnectScreenProps {
  origin: string;
  instanceName: string;
  /** Things to ask for that this instance can make. */
  prompts: ReadonlyArray<string>;
  /** The reader's, and none for a guest. */
  agents: ConnectedAgent[];
  /** Disconnects one of them; answers whether it was connected. */
  disconnect: (id: string) => Promise<boolean>;
  /** Sets the most one may spend in a month and in a day, as typed. Null when it couldn't be. */
  setLimit: (id: string, typed: TypedLimits) => Promise<ConnectedAgent | null>;
}

const date = (value: string) => new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));

/** How much of its limits an agent has used, the month's first. */
function used(agent: ConnectedAgent, { figure, amount }: Money): string {
  const month = agent.limit_credits === null ? null : `${figure(agent.spent_credits)} of ${amount(agent.limit_credits)} used this month`;
  if (agent.daily_limit_credits === null) return month ?? "No spending limit";
  return month ? `${month} · ${figure(agent.spent_today_credits)} of ${figure(agent.daily_limit_credits)} today` : `${figure(agent.spent_today_credits)} of ${amount(agent.daily_limit_credits)} used today`;
}

/** Putting the instance in the agent someone already works in: paste one line and let it do the rest, or pick it and do its two or three steps. */
export function ConnectScreen({ origin, instanceName, prompts, agents, disconnect, setLimit }: ConnectScreenProps) {
  const setups = agentSetups({ server: `${origin}/api/mcp`, instanceName });
  const [chosen, setChosen] = useState(setups[0]?.id ?? "");
  const setup = setups.find(({ id }) => id === chosen);
  return (
    <div className="flex flex-col gap-8">
      <section>
        <h2 className="mb-1 text-body font-semibold">Ask your agent to set it up</h2>
        <p className="mb-3 text-body text-muted-foreground">
          Paste this into it. It connects, or walks you through it, and you sign in. The <a href={`${origin}${SKILL_PATH}`} className="text-foreground underline underline-offset-4">guide it reads</a> also has it show you the price and wait for a yes before it makes anything.
        </p>
        <CodeBlock code={setupLine(origin, instanceName)} fold="words" />
      </section>

      <section>
        <h2 className="mb-3 text-body font-semibold">Or set it up yourself</h2>
        <Segmented label="Your agent" size="sm" options={setups.map(({ id, name }) => ({ value: id, label: name, icon: <AgentMark name={name} /> }))} value={chosen} onValueChange={setChosen} className="mb-4 max-w-full overflow-x-auto [scrollbar-width:none]" />
        {setup?.fromTheInternet && !onTheInternet(origin) ? (
          <p role="status" className="mb-4 rounded-md border border-hairline px-4 py-3 text-caption text-muted-foreground">
            {setup.name} connects over the internet, so it can’t reach {origin}. It can once {instanceName} has a public https address.
          </p>
        ) : null}
        <ol className="flex flex-col gap-5">
          {setup?.steps.map((step, index) => (
            <li key={step.text} className="flex gap-3">
              {setup.eitherWay ? null : <span aria-hidden className="mt-px inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-[11px] text-muted-foreground">{index + 1}</span>}
              <div className="min-w-0 flex-1">
                <p className="text-body">{step.text}</p>
                {step.code ? <CodeBlock code={step.code} fold="code" className="mt-2.5" /> : null}
                {step.link ? (
                  <Button asChild variant="primary" size="sm" className="mt-2.5">
                    <a href={step.link.href} {...(step.link.href.startsWith("https:") ? { target: "_blank", rel: "noreferrer" } : {})}>{step.link.label}<ArrowUpRight aria-hidden /></a>
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {prompts.length > 0 ? (
        <section>
          <h2 className="mb-3 text-body font-semibold">Then ask for something</h2>
          <div className="flex flex-col gap-2">
            {prompts.map((prompt) => <CodeBlock key={prompt} code={prompt} fold="words" />)}
          </div>
        </section>
      ) : null}

      {agents.length > 0 ? <Connected agents={agents} disconnect={disconnect} setLimit={setLimit} instanceName={instanceName} /> : null}
    </div>
  );
}

function Connected({ agents: initial, disconnect, setLimit, instanceName }: { agents: ConnectedAgent[]; disconnect: ConnectScreenProps["disconnect"]; setLimit: ConnectScreenProps["setLimit"]; instanceName: string }) {
  const [agents, setAgents] = useState(initial);
  const money = useMoney();
  const [limiting, setLimiting] = useState<ConnectedAgent | null>(null);
  const [ending, setEnding] = useState<ConnectedAgent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    if (!ending) return;
    setBusy(true);
    const done = await disconnect(ending.id).catch(() => false);
    setBusy(false);
    if (!done) return setError(`${ending.name} wasn’t disconnected. Try again.`);
    setAgents((current) => current.filter(({ id }) => id !== ending.id));
    close();
  };
  const close = () => {
    setEnding(null);
    setError(null);
  };
  const limited = (changed: ConnectedAgent) => {
    setAgents((current) => current.map((agent) => (agent.id === changed.id ? changed : agent)));
    setLimiting(null);
  };
  return (
    <section>
      <h2 className="mb-3 text-body font-semibold">Connected</h2>
      {agents.length === 0 ? <Card className="px-4 py-3 text-caption text-muted-foreground">Nothing is connected.</Card> : (
        <Card className="divide-y divide-hairline">
          {agents.map((agent) => (
            <div key={agent.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <AgentMark name={agent.name} className="size-5 shrink-0" />
              <div className="min-w-56 flex-1">
                <p className="truncate text-body font-medium">{agent.name}</p>
                <p className="text-caption text-muted-foreground">Connected {date(agent.created_at)} · last used {date(agent.last_used_at)}</p>
                <p className="text-caption text-muted-foreground">{used(agent, money)}</p>
              </div>
              <div className="ml-auto flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setLimiting(agent)}>Limit</Button>
                <Button size="sm" variant="ghost" onClick={() => setEnding(agent)}>Disconnect</Button>
              </div>
            </div>
          ))}
        </Card>
      )}
      <Sheet open={ending !== null} onOpenChange={(open) => !open && close()} title={`Disconnect ${ending?.name ?? ""}?`} description={`It can’t use ${instanceName} as you any more, from its next request. What it made stays. You can connect it again.`}>
        {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={close}>Keep it</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => void confirm()}>{busy ? "Disconnecting…" : "Disconnect"}</Button>
        </div>
      </Sheet>
      <Sheet open={limiting !== null} onOpenChange={(open) => !open && setLimiting(null)} title={`Limit what ${limiting?.name ?? ""} spends`} description="It counts what the agent makes in a calendar month, and starts again on the 1st.">
        {limiting ? <LimitForm key={limiting.id} agent={limiting} setLimit={setLimit} onSaved={limited} /> : null}
      </Sheet>
    </section>
  );
}

function LimitForm({ agent, setLimit, onSaved }: { agent: ConnectedAgent; setLimit: ConnectScreenProps["setLimit"]; onSaved: (agent: ConnectedAgent) => void }) {
  const { ownerPays, creditsPerUsd } = useMoney();
  const typed = (credits: number | null) => (credits === null ? "" : ownerPays ? (credits / creditsPerUsd).toFixed(2) : String(credits));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setFailed(false);
    const changed = await setLimit(agent.id, typedLimits(new FormData(event.currentTarget))).catch(() => null);
    setBusy(false);
    if (changed) onSaved(changed);
    else setFailed(true);
  };
  return (
    <form onSubmit={(event) => void save(event)} className="flex flex-col gap-4">
      <AgentLimitFields month={typed(agent.limit_credits)} day={typed(agent.daily_limit_credits)} ownerPays={ownerPays} creditsPerUsd={creditsPerUsd} />
      {failed ? <p role="alert" className="text-caption text-destructive">The limit wasn’t changed. Check the amount and try again.</p> : null}
      <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
    </form>
  );
}
