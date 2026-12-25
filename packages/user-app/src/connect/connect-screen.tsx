"use client";

import type { ConnectedAgent } from "@livepeer/api-client/types";
import { Button, Card, Segmented, Sheet } from "@livepeer/ui";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";

import { CodeBlock } from "../developers/code-block";
import { AgentMark } from "./agent-mark";
import { agentSetups, onTheInternet } from "./setups";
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
}

const date = (value: string) => new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));

/** Putting the instance in the agent someone already works in: paste one line and let it do the rest, or pick it and do its two or three steps. */
export function ConnectScreen({ origin, instanceName, prompts, agents, disconnect }: ConnectScreenProps) {
  const setups = agentSetups({ server: `${origin}/api/mcp`, instanceName });
  const [chosen, setChosen] = useState(setups[0]?.id ?? "");
  const setup = setups.find(({ id }) => id === chosen);
  return (
    <div className="flex flex-col gap-8">
      <section>
        <h2 className="mb-1 text-body font-semibold">Ask your agent to set it up</h2>
        <p className="mb-3 text-body text-muted-foreground">
          Paste this into it. It connects, or walks you through it, and you sign in. The <a href={SKILL_PATH} className="text-foreground underline underline-offset-4">guide it reads</a> also has it show you the price and wait for a yes before it makes anything.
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

      {agents.length > 0 ? <Connected agents={agents} disconnect={disconnect} instanceName={instanceName} /> : null}
    </div>
  );
}

function Connected({ agents: initial, disconnect, instanceName }: { agents: ConnectedAgent[]; disconnect: ConnectScreenProps["disconnect"]; instanceName: string }) {
  const [agents, setAgents] = useState(initial);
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
  return (
    <section>
      <h2 className="mb-3 text-body font-semibold">Connected</h2>
      {agents.length === 0 ? <Card className="px-4 py-3 text-caption text-muted-foreground">Nothing is connected.</Card> : (
        <Card className="divide-y divide-hairline">
          {agents.map((agent) => (
            <div key={agent.id} className="flex items-center gap-4 px-4 py-3">
              <AgentMark name={agent.name} className="size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-medium">{agent.name}</p>
                <p className="text-caption text-muted-foreground">Connected {date(agent.created_at)} · last used {date(agent.last_used_at)}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setEnding(agent)}>Disconnect</Button>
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
    </section>
  );
}
