"use client";

import type { TeamAgent, TeamAgentCancels, TeamAgentKeyDays } from "@livepeer/api-client";
import { Button, Field, Input, Segmented, Sheet } from "@livepeer/ui";
import { Bot } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Copyable } from "../components/copyable";
import { Panel, Status } from "../components/parts";
import { Table } from "../components/table";
import { KeyEnds } from "../components/key-ends";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";
import { changeName } from "./activity";

type Changed = { ok: true; agents: TeamAgent[] } | { ok: false; error: string };
type Keyed = { ok: true; agents: TeamAgent[]; name: string; key: string } | { ok: false; error: string };

export interface TeamAgentsProps {
  agents: TeamAgent[];
  /** The instance's public address. Blank to use the address the console is open at. */
  origin: string;
  /** Where an agent can connect: each is off when its surface is. */
  mcp: boolean;
  api: boolean;
  add: (name: string, days: TeamAgentKeyDays, cancels: TeamAgentCancels) => Promise<Keyed>;
  setPaused: (id: string, paused: boolean) => Promise<Changed>;
  setCancels: (id: string, cancels: TeamAgentCancels) => Promise<Changed>;
  replaceKey: (id: string, days: TeamAgentKeyDays) => Promise<Keyed>;
  remove: (id: string) => Promise<Changed>;
}

/** What an agent lists the instance as: the agent's own name, in letters every shell and agent takes. */
export const listedAs = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "team-agent";

/** Where an agent's key is kept on the computer it runs on. A key typed into a command stays in that computer's history. */
const KEY_VARIABLE = "TEAM_AGENT_KEY";

/** Connects Claude Code. The single quotes hand it the variable's name, and it reads the key itself each time it connects. */
export const connectCommand = (name: string, address: string): string => `claude mcp add --transport http ${listedAs(name)} ${address}/api/mcp --header 'Authorization: Bearer \${${KEY_VARIABLE}}'`;

const LASTS: ReadonlyArray<{ value: `${TeamAgentKeyDays}`; label: string }> = [{ value: "30", label: "30 days" }, { value: "90", label: "90 days" }, { value: "365", label: "1 year" }];

/** How long the key being made works. */
function KeyLasts({ value, onChange }: { value: TeamAgentKeyDays; onChange: (days: TeamAgentKeyDays) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-caption font-medium">Key works for</p>
      <Segmented label="Key works for" options={LASTS} value={`${value}`} onValueChange={(days) => onChange(Number(days) as TeamAgentKeyDays)} />
    </div>
  );
}

const CANCELS: ReadonlyArray<{ value: `${TeamAgentCancels}`; label: string }> = [{ value: "0", label: "None" }, { value: "5", label: "5" }, { value: "20", label: "20" }, { value: "100", label: "100" }];

/** How many stuck jobs an agent may cancel. */
function MayCancel({ value, onChange }: { value: TeamAgentCancels; onChange: (cancels: TeamAgentCancels) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-caption font-medium">Stuck jobs it can cancel a day</p>
      <Segmented label="Stuck jobs it can cancel a day" options={CANCELS} value={`${value}`} onValueChange={(cancels) => onChange(Number(cancels) as TeamAgentCancels)} />
      <p className="mt-1.5 text-caption text-muted-foreground">Jobs that have waited over 10 minutes. Cancelling is free.</p>
    </div>
  );
}

/** The agents on the team. An owner adds, pauses, gives a new key and removes; everyone else on the team sees them. */
export function TeamAgents({ agents: initial, origin, mcp, api, add, setPaused, setCancels, replaceKey, remove }: TeamAgentsProps) {
  const owner = useOperatorCan()("manage_team");
  const [agents, setAgents] = useState(initial);
  const [adding, setAdding] = useState<string | null>(null);
  const [days, setDays] = useState<TeamAgentKeyDays>(90);
  const [cancels, setCancelsTo] = useState<TeamAgentCancels>(0);
  const [made, setMade] = useState<{ name: string; key: string } | null>(null);
  const [managing, setManaging] = useState<{ agent: TeamAgent; step: "manage" | "cancels" | "key" | "remove" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setAdding(null);
    setMade(null);
    setManaging(null);
    setDays(90);
    setCancelsTo(0);
    setError(null);
  };
  /** Makes a change and shows the agents it answers with. A new key stays on screen until it is dismissed. */
  const run = async (change: () => Promise<Changed | Keyed>) => {
    setBusy(true);
    setError(null);
    const result = await change().catch((): Changed => ({ ok: false, error: "That didn’t go through. Look at the list before trying again." }));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setAgents(result.agents);
    close();
    if ("key" in result) setMade({ name: result.name, key: result.key });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (adding !== null) void run(() => add(adding, days, cancels));
  };

  // Only read once a key exists, which is after a click, so the address is the browser's own.
  const address = made ? origin || window.location.origin : "";
  const agent = managing?.agent;
  const problem = error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null;

  return (
    <Panel
      title={`Agents (${agents.length})`}
      description="They watch this instance and post what’s wrong on Alerts. They never see names, emails or what people asked for."
      actions={owner ? <Button size="sm" onClick={() => setAdding("")}><Bot />Add an agent</Button> : undefined}
    >
      <Table
        caption="Agents on the team"
        rows={agents}
        rowKey={(row) => row.id}
        empty="No agents yet."
        columns={[
          {
            key: "name", header: "Agent",
            cell: (row) => (
              <span className="flex flex-col">
                <span className="font-medium">{row.name}</span>
                {row.cancels_per_day > 0 ? <span className="text-[12px] text-muted-foreground">Cancels up to {row.cancels_per_day} a day</span> : null}
                {row.last_refused ? <span className="text-[12px] text-muted-foreground">Last refused: {changeName(row.last_refused.operation).toLowerCase()}, <When at={row.last_refused.at} /></span> : null}
                {row.status === "active" ? <KeyEnds at={row.key_expires_at} soon /> : null}
              </span>
            ),
          },
          { key: "status", header: "Status", cell: (row) => <Status value={row.status} /> },
          { key: "by", header: "Added by", cell: (row) => <span className="text-muted-foreground">{row.added_by ?? "A former owner"}</span>, wide: true },
          { key: "used", header: "Last used", cell: (row) => (row.last_used_at ? <When at={row.last_used_at} /> : "Never"), mono: true, align: "right", wide: true },
          { key: "expires", header: "Key expires", cell: (row) => <KeyEnds at={row.key_expires_at} />, mono: true, align: "right", wide: true },
          ...(owner ? [{ key: "act", header: "", align: "right" as const, cell: (row: TeamAgent) => <Button size="sm" variant="ghost" aria-label={`Manage ${row.name}`} onClick={() => setManaging({ agent: row, step: "manage" })}>Manage</Button> }] : []),
        ]}
      />

      <Sheet open={adding !== null} onOpenChange={(open) => !open && close()} title="Add an agent" description="You’ll get a key to give it.">
        <form onSubmit={submit} className="flex flex-col gap-4">
          {mcp || api ? null : <p className="text-caption text-muted-foreground">The MCP server and the API are both off in Settings, so an agent can’t connect until you switch one on.</p>}
          <Field label="Name">
            <Input value={adding ?? ""} onChange={(event) => setAdding(event.target.value)} placeholder="Night watch" maxLength={40} required autoFocus />
          </Field>
          <KeyLasts value={days} onChange={setDays} />
          <MayCancel value={cancels} onChange={setCancelsTo} />
          {problem}
          <Button type="submit" variant="primary" disabled={busy || !adding?.trim()}>{busy ? "Adding…" : "Add agent"}</Button>
        </form>
      </Sheet>

      <Sheet open={made !== null} onOpenChange={(open) => !open && close()} title="Copy the key now" description="It’s shown once. Give it only to this agent.">
        {made ? (
          <div className="flex flex-col gap-4">
            <Copyable label="Key" value={made.key} />
            {mcp ? <Copyable label="To connect Claude Code, run this" value={connectCommand(made.name, address)} /> : null}
            <p className="text-caption text-muted-foreground">
              {mcp ? <>Where Claude Code runs, save the key as the environment variable <span className="whitespace-nowrap font-mono">{KEY_VARIABLE}</span>. The command reads it from there, so the key isn’t left in your terminal’s history. Another agent needs the address <span className="break-all font-mono">{address}/api/mcp</span> and the key as a bearer token.</> : api ? <>The MCP server is off. The key works as a bearer token at <span className="break-all font-mono">{address}/api/v1</span>.</> : "The MCP server and the API are both off in Settings, so the key opens nothing until you switch one on."}
            </p>
            <Button variant="primary" onClick={close}>Done</Button>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={managing !== null}
        onOpenChange={(open) => !open && close()}
        title={managing?.step === "remove" ? `Remove ${agent?.name}?` : managing?.step === "key" ? `Give ${agent?.name} a new key?` : managing?.step === "cancels" ? `${agent?.name}’s cancel limit` : (agent?.name ?? "")}
        description={managing?.step === "remove" ? "Its key stops working straight away." : managing?.step === "key" ? "The key it has now stops working straight away." : managing?.step === "cancels" ? "It applies from the agent’s next request." : agent?.status === "expired" ? "Its key has expired. Give it a new one to let it work again." : "A paused agent’s key is refused until you resume it."}
      >
        {agent && managing?.step === "manage" ? (
          <div className="flex flex-col gap-2">
            {problem}
            <Button disabled={busy} onClick={() => void run(() => setPaused(agent.id, agent.status !== "paused"))}>{agent.status === "paused" ? "Resume" : "Pause"}</Button>
            <Button disabled={busy} onClick={() => { setCancelsTo(agent.cancels_per_day); setManaging({ agent, step: "cancels" }); }}>Change its cancel limit</Button>
            <Button disabled={busy} onClick={() => setManaging({ agent, step: "key" })}>Replace the key</Button>
            <Button variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => setManaging({ agent, step: "remove" })}>Remove from the team</Button>
          </div>
        ) : agent ? (
          <div className="flex flex-col gap-4">
            {managing?.step === "key" ? <KeyLasts value={days} onChange={setDays} /> : managing?.step === "cancels" ? <MayCancel value={cancels} onChange={setCancelsTo} /> : null}
            {problem}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={close}>Keep it</Button>
              {managing?.step === "key" ? (
                <Button variant="primary" className="flex-1" disabled={busy} onClick={() => void run(() => replaceKey(agent.id, days))}>{busy ? "Replacing…" : "Replace key"}</Button>
              ) : managing?.step === "cancels" ? (
                <Button variant="primary" className="flex-1" disabled={busy || cancels === agent.cancels_per_day} onClick={() => void run(() => setCancels(agent.id, cancels))}>{busy ? "Saving…" : "Save"}</Button>
              ) : (
                <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => void run(() => remove(agent.id))}>{busy ? "Removing…" : "Remove"}</Button>
              )}
            </div>
          </div>
        ) : null}
      </Sheet>
    </Panel>
  );
}
