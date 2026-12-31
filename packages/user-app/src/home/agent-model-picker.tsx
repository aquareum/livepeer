"use client";

import type { AgentModel } from "@livepeer/api-client/types";
import { useEffect, useMemo } from "react";

import { CreatureMark, useHouseBrand } from "../creature/creature";
import { agentModelEntries } from "../lib/capability-menu";
import { MenuPicker } from "./offering-picker";

export interface AgentModelPickerProps {
  /** The language models on offer (`listAgentModels`). */
  models: ReadonlyArray<AgentModel>;
  /** The language model that runs the agent; `null` is Agent, which picks for each request. */
  value: string | null;
  onValueChange: (model: string | null) => void;
}

/**
 * Chooses the language model that runs the agent, shown only when there is more than one to choose:
 * the agent reads the request, plans the steps and picks a capability for each. What gets made is
 * the agent's call, steered by the words, what is attached and the starting points; capabilities are
 * chosen directly in Create.
 */
export function AgentModelPicker({ models, value, onValueChange }: AgentModelPickerProps) {
  const entries = useMemo(() => agentModelEntries(models), [models]);
  const house = useHouseBrand();
  // With one model or none, Agent is the only real choice, so there is nothing to pick, and a model
  // carried over from an earlier message must not ride along unseen.
  const choosing = entries.length >= 2;
  useEffect(() => {
    if (!choosing && value !== null) onValueChange(null);
  }, [choosing, value, onValueChange]);
  if (!choosing) return null;
  return (
    <MenuPicker
      entries={entries}
      value={value}
      onValueChange={onValueChange}
      auto={{ label: "Agent", description: "Picks a model for each request", ...(house ? { mark: <CreatureMark className="text-muted-foreground" /> } : {}) }}
      side="top"
      className="h-10 rounded-tool pl-3 text-body font-normal md:h-9"
    />
  );
}
