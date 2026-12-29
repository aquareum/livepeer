import type { AgentPermission, AgentPermissionKind, AgentProposal, AgentProposalChange } from "../types";
import type { OperatorAction } from "./roles";
import type { ServerProgram } from "./types";

/** What a change is made to. */
export type ProposalTarget = "model" | "account" | "job" | "program";

interface ProposalKind {
  target: ProposalTarget;
  /** Which of an owner's choices about an agent it falls under. Null: an agent never proposes it, whatever an owner chose. */
  kind: AgentPermissionKind | null;
  /** What whoever approves it must be allowed to do themselves. */
  needs: OperatorAction;
  /** The change in words that read on from "Night watch wants to". */
  asks: (name: string, amount: number) => string;
  /** The same once it is made, to read on from "Night watch". */
  did: (name: string, amount: number) => string;
  /** What approving it means for people, in one sentence. */
  effect: string;
}

const dollars = (amount: number) => `$${amount.toFixed(2)}`;

/**
 * Every change an agent on the team can propose, or make itself where an owner lets it, and those only a person asks for, in
 * the console's chat. What isn't here neither can: keys, the team, funding and an agent's own permissions never are, so no
 * approval pressed in a hurry can give an agent more than it has.
 */
export const PROPOSALS: Readonly<Record<AgentProposalChange, ProposalKind>> = {
  switch_model_off: { target: "model", kind: "models", needs: "switch_capability", asks: (name) => `switch off ${name}`, did: (name) => `switched off ${name}`, effect: "Nobody can use it until it’s switched on again." },
  switch_model_on: { target: "model", kind: "models", needs: "switch_capability", asks: (name) => `switch on ${name}`, did: (name) => `switched on ${name}`, effect: "People can use it right away." },
  set_markup: { target: "model", kind: "prices", needs: "set_pricing", asks: (name, amount) => `set the markup on ${name} to ${amount}`, did: (name, amount) => `set the markup on ${name} to ${amount}`, effect: "It changes what people pay for this model." },
  suspend_account: { target: "account", kind: "accounts", needs: "suspend_account", asks: (name) => `suspend ${name}`, did: (name) => `suspended ${name}`, effect: "They’re signed out and can’t make anything until someone resumes them." },
  resume_account: { target: "account", kind: "accounts", needs: "suspend_account", asks: (name) => `resume ${name}`, did: (name) => `resumed ${name}`, effect: "They can sign in and make things again." },
  add_credit: { target: "account", kind: "credit", needs: "adjust_account", asks: (name, amount) => `add ${dollars(amount)} to ${name}`, did: (name, amount) => `added ${dollars(amount)} to ${name}`, effect: "It comes out of your funding." },
  cancel_job: { target: "job", kind: "jobs", needs: "cancel_job", asks: (name) => `cancel ${name}`, did: (name) => `cancelled ${name}`, effect: "It costs nothing, and whoever asked for it can ask again." },
  restart_program: { target: "program", kind: null, needs: "restart_server", asks: (name) => `restart ${name}`, did: (name) => `restarted ${name}`, effect: "Nothing new can be made until it’s back." },
};

export const PROPOSAL_CHANGES = Object.keys(PROPOSALS) as AgentProposalChange[];

/** The ones an agent can propose. */
export const AGENT_CHANGES = PROPOSAL_CHANGES.filter((change) => PROPOSALS[change].kind !== null);

interface PermissionChoice {
  /** What it lets an agent do, for the owner deciding. Switching is on and off, and suspending is resuming too. */
  label: string;
  /** The same in a word, for a list. */
  short: string;
  /** The limits for a day an owner can pick from. None: a person always decides, as for what people pay. */
  limits: readonly number[];
  /** What a limit counts. */
  counts: "changes" | "dollars";
}

/** Everything an owner decides about for each agent. What isn't here is never an agent's to do. */
export const PERMISSIONS: Readonly<Record<AgentPermissionKind, PermissionChoice>> = {
  jobs: { label: "Cancel stuck jobs", short: "jobs", limits: [5, 20, 100], counts: "changes" },
  models: { label: "Switch models", short: "models", limits: [1, 5, 20], counts: "changes" },
  accounts: { label: "Suspend accounts", short: "accounts", limits: [1, 5, 20], counts: "changes" },
  credit: { label: "Add credit", short: "credit", limits: [5, 20, 100], counts: "dollars" },
  prices: { label: "Set markups", short: "markups", limits: [], counts: "changes" },
};

export const PERMISSION_KINDS = Object.keys(PERMISSIONS) as AgentPermissionKind[];

/** Whether a permission is one an owner can give. */
export const isPermission = ({ kind, mode, per_day }: { kind: unknown; mode: unknown; per_day: unknown }): boolean => {
  const choice = Object.hasOwn(PERMISSIONS, String(kind)) ? PERMISSIONS[kind as AgentPermissionKind] : undefined;
  return choice !== undefined && (mode === "own" ? choice.limits.includes(per_day as number) : (mode === "asks" || mode === "never") && per_day === null);
};

/** What an agent may do about every kind of change, given the ones an owner chose. Anything not chosen, or not a choice there is, asks first. */
export const permissionsWith = (chosen: readonly AgentPermission[]): AgentPermission[] =>
  PERMISSION_KINDS.map((kind) => {
    const found = chosen.findLast((entry) => entry.kind === kind && isPermission(entry));
    return found ? { kind, mode: found.mode, per_day: found.per_day } : { kind, mode: "asks", per_day: null };
  });

/** How many of a kind an agent makes itself in a day. 0 when a person decides each. */
export const onItsOwn = (permissions: readonly AgentPermission[], kind: AgentPermissionKind | null): number => {
  const permission = permissions.find((entry) => entry.kind === kind);
  return permission?.mode === "own" ? (permission.per_day ?? 0) : 0;
};

/** A permission in words: "Asks first", "On its own, 5 a day" or "Never". */
export function permissionWords({ kind, mode, per_day }: AgentPermission): string {
  if (mode !== "own") return mode === "asks" ? "Asks first" : "Never";
  return `On its own, ${PERMISSIONS[kind].counts === "dollars" ? "$" : ""}${per_day} a day`;
}

/** Whether a change needs an amount: money for credit, a multiple for a markup. */
export const takesAmount = (change: AgentProposalChange): boolean => change === "add_credit" || change === "set_markup";

/** What each program is called in a sentence, and as a label. */
export const SERVER_PROGRAMS: Record<ServerProgram, { said: string; label: string }> = {
  console: { said: "the console", label: "Console" },
  engine: { said: "the engine", label: "Engine" },
  discovery: { said: "the list of GPU operators", label: "GPU operator list" },
};

/** What a change is made to where nobody may be named: "an account". One of the instance's own programs is nobody. */
function anyOf({ change, target }: InPublic): string {
  if (target && PROPOSALS[change].target === "program") return SERVER_PROGRAMS[target as ServerProgram].said;
  return `${PROPOSALS[change].target === "account" ? "an" : "a"} ${PROPOSALS[change].target}`;
}

type InPublic = Pick<AgentProposal, "change" | "amount"> & { target?: string };

/** What a proposal asks for where nobody may be named, as in an email: "suspend an account". */
export const proposalInPublic = (proposal: InPublic): string => PROPOSALS[proposal.change].asks(anyOf(proposal), proposal.amount ?? 0);

/** The same once it is made: "suspended an account". */
export const madeInPublic = (proposal: InPublic): string => PROPOSALS[proposal.change].did(anyOf(proposal), proposal.amount ?? 0);
