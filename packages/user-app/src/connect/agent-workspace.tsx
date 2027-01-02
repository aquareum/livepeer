"use client";

import { Select } from "@livepeer/ui";
import { useState } from "react";

import { AgentLimitFields } from "./limit-fields";

/** A workspace an agent could be connected in, with the limit its month starts at and whether that is in dollars there. */
export interface AgentWorkspace {
  id: string;
  name: string;
  month: string;
  ownerPays: boolean;
}

/** Where an agent will work and what it may spend there. Someone with one workspace is only asked the second. */
export function AgentWorkspaceFields({ workspaces, current, creditsPerUsd }: { workspaces: readonly AgentWorkspace[]; current: string; creditsPerUsd: number }) {
  const [id, setId] = useState(current);
  const chosen = workspaces.find((entry) => entry.id === id) ?? workspaces[0]!;
  return (
    <div className="flex flex-col gap-4">
      <input type="hidden" name="workspace" value={chosen.id} />
      {workspaces.length > 1 ? (
        <div>
          <label htmlFor="agent-workspace" className="mb-1.5 block text-caption font-medium text-foreground">Workspace</label>
          <Select id="agent-workspace" searchLabel="Find a workspace" groups={[{ options: workspaces.map(({ id: value, name }) => ({ value, label: name })) }]} value={chosen.id} onValueChange={setId} />
          <span className="mt-1.5 block text-caption text-subtle-foreground">It spends from this one, and sees only what you can see there.</span>
        </div>
      ) : null}
      {/* Keyed: a limit typed in credits isn't one in dollars. */}
      <AgentLimitFields key={String(chosen.ownerPays)} month={chosen.month} ownerPays={chosen.ownerPays} creditsPerUsd={creditsPerUsd} />
    </div>
  );
}
