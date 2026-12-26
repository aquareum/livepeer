"use client";

import type { AgentPermission, TeamAgent, TeamAgentKeyDays } from "@livepeer/api-client";
import { PERMISSIONS, permissionWords } from "@livepeer/api-client/proposals";
import { Button, Field, Input, Segmented, Select, Sheet } from "@livepeer/ui";
import { Bot } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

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
  add: (name: string, days: TeamAgentKeyDays) => Promise<Keyed>;
  setPaused: (id: string, paused: boolean) => Promise<Changed>;
  setPermissions: (id: string, permissions: AgentPermission[]) => Promise<Changed>;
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

/** A choice as the list holds it: "asks", "never", or how many a day. */
const choiceOf = ({ mode, per_day }: AgentPermission): string => (mode === "own" ? `${per_day}` : mode);
const permissionFrom = (kind: AgentPermission["kind"], choice: string): AgentPermission => (choice === "asks" || choice === "never" ? { kind, mode: choice, per_day: null } : { kind, mode: "own", per_day: Number(choice) });

/** What an agent may do about each kind of change, a line for each. */
function Permissions({ value, onChange }: { value: readonly AgentPermission[]; onChange: (permissions: AgentPermission[]) => void }) {
  const id = useId();
  return (
    <ul className="divide-y divide-hairline border-y border-hairline">
      {value.map((permission) => {
        const { label, limits } = PERMISSIONS[permission.kind];
        const field = `${id}-${permission.kind}`;
        return (
          <li key={permission.kind} className="flex items-center justify-between gap-4 py-2.5">
            <label htmlFor={field} className="min-w-0 text-body">{label}</label>
            <Select
              id={field}
              className="h-9 w-[11.5rem] shrink-0 text-[13px]"
              searchLabel={label}
              groups={[{ options: ["asks", ...limits.map(String), "never"].map((choice) => ({ value: choice, label: permissionWords(permissionFrom(permission.kind, choice)) })) }]}
              value={choiceOf(permission)}
              onValueChange={(choice) => onChange(value.map((entry) => (entry.kind === permission.kind ? permissionFrom(entry.kind, choice) : entry)))}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** What an agent does without asking, in a few words: "On its own: jobs, models". */
const ownWork = (permissions: readonly AgentPermission[]): string => permissions.filter(({ mode }) => mode === "own").map(({ kind }) => PERMISSIONS[kind].short).join(", ");

/** The agents on the team. An owner adds, pauses, gives a new key and removes; everyone else on the team sees them. */
export function TeamAgents({ agents: initial, origin, mcp, api, add, setPaused, setPermissions, replaceKey, remove }: TeamAgentsProps) {
  const owner = useOperatorCan()("manage_team");
  const [agents, setAgents] = useState(initial);
  const [adding, setAdding] = useState<string | null>(null);
  const [days, setDays] = useState<TeamAgentKeyDays>(90);
  const [chosen, setChosen] = useState<AgentPermission[]>([]);
  const [made, setMade] = useState<{ name: string; key: string } | null>(null);
  const [managing, setManaging] = useState<{ agent: TeamAgent; step: "manage" | "permissions" | "key" | "remove" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setAdding(null);
    setMade(null);
    setManaging(null);
    setDays(90);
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
    if (adding !== null) void run(() => add(adding, days));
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
                {ownWork(row.permissions) ? <span className="text-[12px] text-muted-foreground">On its own: {ownWork(row.permissions)}</span> : null}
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

      <Sheet open={adding !== null} onOpenChange={(open) => !open && close()} title="Add an agent" description="You’ll get a key to give it. It asks before it changes anything.">
        <form onSubmit={submit} className="flex flex-col gap-4">
          {mcp || api ? null : <p className="text-caption text-muted-foreground">The MCP server and the API are both off in Settings, so an agent can’t connect until you switch one on.</p>}
          <Field label="Name">
            <Input value={adding ?? ""} onChange={(event) => setAdding(event.target.value)} placeholder="Night watch" maxLength={40} required autoFocus />
          </Field>
          <KeyLasts value={days} onChange={setDays} />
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
        title={managing?.step === "remove" ? `Remove ${agent?.name}?` : managing?.step === "key" ? `Give ${agent?.name} a new key?` : managing?.step === "permissions" ? `What ${agent?.name} can do` : (agent?.name ?? "")}
        description={managing?.step === "remove" ? "Its key stops working straight away." : managing?.step === "key" ? "The key it has now stops working straight away." : managing?.step === "permissions" ? "Past a daily limit, it asks first." : agent?.status === "expired" ? "Its key has expired. Give it a new one to let it work again." : "A paused agent’s key is refused until you resume it."}
      >
        {agent && managing?.step === "manage" ? (
          <div className="flex flex-col gap-2">
            {problem}
            <Button disabled={busy} onClick={() => void run(() => setPaused(agent.id, agent.status !== "paused"))}>{agent.status === "paused" ? "Resume" : "Pause"}</Button>
            <Button disabled={busy} onClick={() => { setChosen(agent.permissions); setManaging({ agent, step: "permissions" }); }}>Choose what it can do</Button>
            <Button disabled={busy} onClick={() => setManaging({ agent, step: "key" })}>Replace the key</Button>
            <Button variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => setManaging({ agent, step: "remove" })}>Remove from the team</Button>
          </div>
        ) : agent ? (
          <div className="flex flex-col gap-4">
            {managing?.step === "key" ? <KeyLasts value={days} onChange={setDays} /> : managing?.step === "permissions" ? <Permissions value={chosen} onChange={setChosen} /> : null}
            {problem}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={close}>{managing?.step === "permissions" ? "Cancel" : "Keep it"}</Button>
              {managing?.step === "key" ? (
                <Button variant="primary" className="flex-1" disabled={busy} onClick={() => void run(() => replaceKey(agent.id, days))}>{busy ? "Replacing…" : "Replace key"}</Button>
              ) : managing?.step === "permissions" ? (
                <Button variant="primary" className="flex-1" disabled={busy || agent.permissions.every((permission, index) => permission.kind === chosen[index]?.kind && choiceOf(permission) === choiceOf(chosen[index]))} onClick={() => void run(() => setPermissions(agent.id, chosen))}>{busy ? "Saving…" : "Save"}</Button>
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
