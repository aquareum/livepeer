import type { AgentProposal, AgentProposalChange } from "../types";
import type { OperatorAction } from "./roles";

/** What a change is made to. */
export type ProposalTarget = "model" | "account" | "job";

interface ProposalKind {
  target: ProposalTarget;
  /** What whoever approves it must be allowed to do themselves. */
  needs: OperatorAction;
  /** The change in words that read on from "Night watch wants to". */
  asks: (name: string, amount: number) => string;
  /** What approving it means for people, in one sentence. */
  effect: string;
}

const dollars = (amount: number) => `$${amount.toFixed(2)}`;

/**
 * Everything an agent on the team can propose. What isn't here can't be: keys, the team, funding and an agent's own
 * permissions never are, so no approval pressed in a hurry can give an agent more than it has.
 */
export const PROPOSALS: Readonly<Record<AgentProposalChange, ProposalKind>> = {
  switch_model_off: { target: "model", needs: "switch_capability", asks: (name) => `switch off ${name}`, effect: "Nobody can use it until it’s switched on again." },
  switch_model_on: { target: "model", needs: "switch_capability", asks: (name) => `switch on ${name}`, effect: "People can use it right away." },
  set_markup: { target: "model", needs: "set_pricing", asks: (name, amount) => `set the markup on ${name} to ${amount}`, effect: "It changes what people pay for this model." },
  suspend_account: { target: "account", needs: "suspend_account", asks: (name) => `suspend ${name}`, effect: "They’re signed out and can’t make anything until someone resumes them." },
  resume_account: { target: "account", needs: "suspend_account", asks: (name) => `resume ${name}`, effect: "They can sign in and make things again." },
  add_credit: { target: "account", needs: "adjust_account", asks: (name, amount) => `add ${dollars(amount)} to ${name}`, effect: "It comes out of your funding." },
  cancel_job: { target: "job", needs: "cancel_job", asks: (name) => `cancel ${name}`, effect: "It costs nothing, and whoever asked for it can ask again." },
};

export const PROPOSAL_CHANGES = Object.keys(PROPOSALS) as AgentProposalChange[];

/** Whether a change needs an amount: money for credit, a multiple for a markup. */
export const takesAmount = (change: AgentProposalChange): boolean => change === "add_credit" || change === "set_markup";

/** What a proposal asks for where nobody may be named, as in an email: "suspend an account". */
export function proposalInPublic({ change, amount }: Pick<AgentProposal, "change" | "amount">): string {
  const { target, asks } = PROPOSALS[change];
  return asks(`${target === "account" ? "an" : "a"} ${target}`, amount ?? 0);
}
