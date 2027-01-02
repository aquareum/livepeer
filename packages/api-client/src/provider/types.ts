import { modelOf } from "@livepeer/config/session-apps";

/**
 * The payment and identity provider behind the engine, in the engine's terms: grants fund
 * allocations, an allocation is a user's budget, usage is what was spent, a plan is the
 * provider's plan. Nothing here is a second ledger: every amount is read from the provider.
 */

export interface Money {
  /** Decimal string, as the engine and providers report amounts. */
  amount: string;
  currency: string;
}

export interface ProviderUser {
  id: string;
  name: string;
  email: string | null;
  role: "user" | "operator";
  status: "active" | "paused" | "revoked";
  created_at: string;
}

export interface Grant {
  id: string;
  label: string;
  funded: Money;
  allocated: Money;
  spent: Money;
  /** When it was made, where the provider says. */
  created_at: string | null;
}

export interface Allocation {
  id: string;
  grant_id: string;
  /** The account the budget belongs to: a person, or a workspace. */
  user_id: string;
  status: "active" | "paused" | "revoked";
  granted: Money;
  spent: Money;
  available: Money;
}

export interface PlanAllowance {
  /** Credits included each period. */
  credits: number;
  period: "month" | "year";
  /** Months unused credits carry forward; 0 means they expire. */
  rollover_months: number;
}

export interface Plan {
  id: string;
  name: string;
  description: string;
  price: Money;
  interval: "month" | "year";
  allowance: PlanAllowance;
  features: string[];
  /** Multiplier on wholesale cost for subscribers; null uses the instance default. */
  markup: number | null;
  active: boolean;
}

/** A one-off top-up the provider sells at a fixed price. Buying one adds to the user's allocation. */
export interface CreditPack {
  id: string;
  credits: number;
  price: Money;
  /** Shown first and marked to users. At most one pack is. */
  popular: boolean;
  /** Offered to users. Packs are withdrawn rather than deleted, so past purchases still name them. */
  active: boolean;
}

/**
 * Top-ups of an amount the user chooses, beside the fixed packs. The operator switches them on and
 * sets the limits; card processors have minimum charges, and fees make very small top-ups a loss.
 */
export interface TopUpRange {
  enabled: boolean;
  min: Money;
  max: Money;
}

export interface UsageEntry {
  id: string;
  /** The account that was charged: a person, or a workspace. */
  user_id: string;
  /** The person who ran it. On a personal account that is the account's own id; null when an API key ran it. */
  member_id: string | null;
  /** The API key that ran it, or null when a person did. */
  key_id: string | null;
  app: string;
  /** What the network charged. */
  wholesale: Money;
  /** What the user was charged, in credits. */
  credits: number;
  status: "delivered" | "failed_after_payment" | "pending";
  created_at: string;
}

export interface UsageSummary {
  credits: number;
  wholesale: Money;
  jobs: number;
  by_app: Array<{ app: string; credits: number; jobs: number }>;
}

export type WorkspaceRole = "owner" | "admin" | "member";

/**
 * What everyone works in, and what pays: one person's, a team's, or the company's that runs the instance. Its id is an account id: it has an allocation, a plan and
 * usage exactly as a person's id does, so `budgets`, `plans` and `usage` take it unchanged.
 */
export interface Workspace {
  id: string;
  name: string;
  /** Paused by the operator: nobody can spend from it. Its members' own accounts are untouched. */
  status: "active" | "paused";
  owner_id: string;
  /** Whose money it spends: the instance's own, for the company's workspaces, or its customer's. Absent from an instance of an earlier version. */
  paid_by?: "instance" | "customer";
  member_count: number;
  created_at: string;
}

export interface WorkspaceMember {
  workspace_id: string;
  user_id: string;
  name: string;
  email: string | null;
  role: WorkspaceRole;
  joined_at: string;
}

/** One of a person's memberships. */
export interface WorkspaceMembership {
  workspace: Workspace;
  role: WorkspaceRole;
}

export interface WorkspaceInvitation {
  id: string;
  workspace_id: string;
  workspace_name: string;
  /** Whose invitation it is. With one, only an account with that address can answer it; without, whoever has the link. */
  email: string | null;
  /** The role the person joins with. Ownership is transferred, never invited. */
  role: Exclude<WorkspaceRole, "owner">;
  /** The inviting member's id and name. */
  invited_by: string;
  invited_by_name: string;
  /** What the invitation link carries. Whoever holds it can answer the invitation. */
  token: string;
  created_at: string;
  expires_at: string;
  status: "pending" | "accepted" | "declined" | "revoked" | "expired";
}

/** What one member, or one API key, has used of a workspace's credit. Exactly one of the two ids is set. */
export interface MemberUsage {
  member_id: string | null;
  key_id: string | null;
  credits: number;
  jobs: number;
  last_used_at: string | null;
}

/**
 * Someone an owner's own product serves. Made by the owner's backend under its own id, in the shape PymtHouse
 * documents; they never sign in to the instance (docs/owner-and-merchant.md, H17).
 */
export interface Customer {
  id: string;
  /** The owner's own id for them, which is how their backend names them. */
  external_id: string;
  name: string | null;
  email: string | null;
  status: "active" | "inactive";
  /** The most they may spend. Null has none: what they run is paid from the instance's own budget. */
  limit: Money | null;
  spent: Money;
  jobs: number;
  last_used_at: string | null;
  created_at: string;
}

/** A key a customer's jobs can be run with. The key itself is shown once, when it is made. */
export interface CustomerKey {
  id: string;
  label: string;
  prefix: string;
  created_at: string;
  revoked_at: string | null;
}

/** What the connected provider can do, so the UI can say so instead of failing. */
export interface ProviderFeatures {
  users: boolean;
  grants: boolean;
  /** More than one grant can exist, and this instance can make them. */
  create_grants: boolean;
  /** This instance can add funding to a grant with the credentials it holds. */
  fund_grants: boolean;
  /** The clearinghouse takes a card for what it adds, so nobody here needs ETH. Left out by an instance older than card payments. */
  fund_by_card?: boolean;
  plans: boolean;
  allowances: boolean;
  credit_packs: boolean;
  /** Top-ups of an amount the user chooses. */
  custom_top_up: boolean;
  invoices: boolean;
  oidc: boolean;
  /** Shared accounts with members and roles. */
  workspaces: boolean;
  /** Customers made by an owner's backend. */
  customers: boolean;
}

export class UnsupportedByProvider extends Error {
  constructor(provider: string, operation: string) {
    super(`${provider} does not support ${operation}`);
    this.name = "UnsupportedByProvider";
  }
}

/** What the clearinghouse takes by card at once, and whether it is only trying it out. */
export interface CardLimits {
  min: Money;
  max: Money;
  /** Stripe's test mode: no card is charged. */
  test: boolean;
}

/**
 * Where a card payment has got to. `adding` is paid and on its way, with nothing to do but wait. `needs_person` is
 * paid and refused by the clearinghouse, whose people have to look at it: nobody should pay again for it.
 */
export interface CardPayment {
  id: string;
  state: "unpaid" | "expired" | "adding" | "added" | "needs_person";
  amount: Money;
  /** Whose credit it is for, when a customer paid. Null or absent when it is for the instance's own funds. */
  account_id?: string | null;
}

/** A customer paying the instance by card, and what they get for it. */
export interface CardSale {
  account_id: string;
  /** What it adds to their balance at the engine, which is less than they pay where the instance keeps a markup. */
  adds: Money;
  /** What Stripe's page and the receipt call it. */
  label: string;
}

/** The card payment service refused, or didn't answer (`status` null). */
export class CardPaymentsError extends Error {
  readonly status: number | null;
  readonly code: string | null;
  constructor(status: number | null, code: string | null) {
    super(status === null ? "The card payment service didn't answer" : `The card payment service answered ${status}${code ? ` (${code})` : ""}`);
    this.name = "CardPaymentsError";
    this.status = status;
    this.code = code;
  }
}

export interface PaymentProvider {
  readonly id: "mock" | "batteries" | "pymthouse";
  readonly name: string;
  readonly features: ProviderFeatures;

  identity: {
    listUsers(): Promise<ProviderUser[]>;
    getUser(id: string): Promise<ProviderUser | null>;
    /**
     * Whether the provider has seen this person before: a user record where it keeps them, an allocation
     * where it doesn't. An instance that is closed to new accounts asks this at sign-in.
     */
    isKnown(id: string): Promise<boolean>;
    setUserStatus(id: string, status: ProviderUser["status"]): Promise<ProviderUser>;
    setUserRole(id: string, role: ProviderUser["role"]): Promise<ProviderUser>;
    /** Deletes a user and closes their allocation, on their own request. App stores require it (engine question Q14). */
    /** Answers with the ids of the workspaces that went with them. */
    deleteUser(id: string): Promise<string[]>;
  };

  budgets: {
    listGrants(): Promise<Grant[]>;
    createGrant(input: { label: string; amount: Money }): Promise<Grant>;
    /**
     * Adds to a grant. `operationRef` names this one addition (`isOperationRef`): repeating it with the same
     * reference adds nothing more, so a try that got no answer is repeated with its own reference, never a
     * new one. A try whose answer is not known rejects with `OutcomeUnknown`.
     */
    fundGrant(id: string, amount: Money, operationRef: string): Promise<Grant>;
    /** `accountId` here and below is a person's id or a workspace's: whichever account owns the budget. */
    getAllocation(accountId: string): Promise<Allocation | null>;
    provisionAllocation(input: { userId: string; grantId: string; amount: Money }): Promise<Allocation>;
    /** A one-off addition to an account's allocation, added once per `operationRef` as above. A credit pack is this. */
    topUpAllocation(accountId: string, amount: Money, operationRef: string): Promise<Allocation>;
    /** Ends an account's allocation for good. What it hadn't spent goes back to the grant. */
    closeAllocation(accountId: string): Promise<void>;
  };

  /** Adding to this instance's funds by card, where `features.fund_by_card`, or to a customer's credit when one is named. The clearinghouse takes the payment, and adds it once. */
  cards: {
    limits(): Promise<CardLimits>;
    /**
     * Opens a page of Stripe's to pay on. The payer comes back to `returnUrl`, with `card_payment` and the payment's id
     * in it once they have paid. `requestRef` names this one press of the button: repeating it gives the same page.
     */
    start(input: { amount: Money; returnUrl: string; requestRef: string; customer?: CardSale }): Promise<{ id: string; url: string }>;
    /** Null when this instance has no such payment. Reading one that is paid also adds it, if that hasn't happened yet. */
    read(id: string): Promise<CardPayment | null>;
  };

  plans: {
    listPlans(): Promise<Plan[]>;
    createPlan(input: Omit<Plan, "id">): Promise<Plan>;
    updatePlan(id: string, patch: Partial<Omit<Plan, "id">>): Promise<Plan>;
    /** The plan of an account: a person's, or a workspace's. */
    getUserPlan(accountId: string): Promise<Plan | null>;
    assignPlan(accountId: string, planId: string | null): Promise<Plan | null>;
    /** Every pack, offered or not, cheapest first. */
    listCreditPacks(): Promise<CreditPack[]>;
    createCreditPack(input: Omit<CreditPack, "id">): Promise<CreditPack>;
    updateCreditPack(id: string, patch: Partial<Omit<CreditPack, "id">>): Promise<CreditPack>;
    getTopUpRange(): Promise<TopUpRange>;
    updateTopUpRange(patch: Partial<TopUpRange>): Promise<TopUpRange>;
  };

  /** `pricing` is what a job is charged at, for a provider that keeps only what the network was paid. */
  usage: {
    /** `userId` is the account charged; `memberId` narrows a workspace's usage to one person's. */
    listUsage(filter: { userId?: string; memberId?: string; limit?: number; pricing?: MarkupRule }): Promise<UsageEntry[]>;
    getUsageSummary(filter: { userId?: string; memberId?: string; pricing?: MarkupRule }): Promise<UsageSummary>;
    /** A workspace's usage by who caused it: one row per member and per API key, most used first. */
    getUsageByMember(accountId: string, pricing?: MarkupRule): Promise<MemberUsage[]>;
  };

  /** An owner's customers. `id` is the provider's, and `external_id` the owner's. Only their record is kept apart from budgets. */
  customers: {
    list(): Promise<Customer[]>;
    get(id: string): Promise<Customer | null>;
    /** Makes a customer, or changes the one that already has that id: asking twice makes one. */
    upsert(input: { external_id: string; name?: string | null; email?: string | null }): Promise<Customer>;
    /** An inactive customer runs nothing and their keys are refused. Nothing is deleted. */
    setStatus(id: string, status: Customer["status"]): Promise<Customer>;
    /** A limit can't be less than what they have already spent. Null takes it away. */
    setLimit(id: string, limit: Money | null): Promise<Customer>;
    listUsage(id: string, limit?: number): Promise<UsageEntry[]>;
    listKeys(id: string): Promise<CustomerKey[]>;
    createKey(id: string, label: string): Promise<{ key: CustomerKey; secret: string }>;
    revokeKey(id: string, keyId: string): Promise<CustomerKey>;
  };

  /**
   * Shared accounts, in the shape PymtHouse is expected to expose (docs/workspaces.md; questions Q18 to Q24).
   * The provider holds membership and invitations, so the app stores neither. It keeps the invariants: one
   * owner, who can't be removed or demoted, but for the company's, where owners come from the Team; who may ask for what is the app's rule (`can` in workspaces.ts).
   */
  workspaces: {
    /** Every workspace, for the operator. */
    list(): Promise<Workspace[]>;
    /** The person's own first, then by name. */
    listForUser(userId: string): Promise<WorkspaceMembership[]>;
    /**
     * Gives someone a workspace of their own, with their id and name, unless they have one or the company's is theirs to
     * work in. Everyone has one, however they arrived, so what they pay for themselves has a place. Answers with all of theirs.
     */
    openFor(person: { id: string; name: string; email?: string | null }): Promise<WorkspaceMembership[]>;
    get(id: string): Promise<Workspace | null>;
    /** Opens a workspace with the owner as its only member and an empty allocation. `paidBy` is "instance" for the company's own, and its customer otherwise. */
    create(input: { name: string; ownerId: string; paidBy?: NonNullable<Workspace["paid_by"]> }): Promise<Workspace>;
    rename(id: string, name: string): Promise<Workspace>;
    /** Pausing a workspace pauses its allocation. */
    setStatus(id: string, status: Workspace["status"]): Promise<Workspace>;
    listMembers(id: string): Promise<WorkspaceMember[]>;
    setMemberRole(id: string, userId: string, role: Exclude<WorkspaceRole, "owner">): Promise<WorkspaceMember>;
    /**
     * Puts someone in the company's own workspace, or changes their part in it. Its people are the Team's and their parts
     * follow the roles there, so unlike a customer's it can have several owners (docs/workspaces.md, section 11).
     */
    seat(id: string, person: { id: string; name: string; email?: string | null }, role: WorkspaceRole): Promise<WorkspaceMember>;
    /** Also how a member leaves. An owner can't go, except from the company's, whose last owner the Team keeps. */
    removeMember(id: string, userId: string): Promise<void>;
    /** The new owner must already be a member; the old owner becomes an admin. */
    transferOwnership(id: string, toUserId: string): Promise<Workspace>;
    /** Invitations still waiting for an answer. */
    listInvitations(id: string): Promise<WorkspaceInvitation[]>;
    /** Invitations waiting for the person, matched on their email. */
    listInvitationsForUser(userId: string): Promise<WorkspaceInvitation[]>;
    getInvitation(token: string): Promise<WorkspaceInvitation | null>;
    /** Inviting an address that already has an invitation waiting renews it: this is also "resend". */
    invite(id: string, input: { email: string | null; role: Exclude<WorkspaceRole, "owner">; invitedBy: string }): Promise<WorkspaceInvitation>;
    revokeInvitation(invitationId: string): Promise<void>;
    acceptInvitation(token: string, userId: string): Promise<WorkspaceMembership>;
    declineInvitation(token: string): Promise<void>;
  };
}

export interface MarkupRule {
  creditsPerUsd: number;
  default: number;
  perApp?: Record<string, number>;
  /**
   * The markup is kept back when credits are bought, since the engine takes only the network's price for a job: a credit
   * stands for less of the network's work than was paid for it. It has to be one markup for every model, so there is no
   * `perApp`.
   */
  keptBack?: boolean;
  /** Say amounts in dollars, not credits: the instance's owner pays, and nobody buys credits there. */
  inDollars?: boolean;
}

/** The rule an instance starts with, for whoever isn't told another. */
export const USUAL_PRICING: MarkupRule = { creditsPerUsd: 100, default: 1.3 };

/** Dollars as a person reads them: "$0.42", with a third place only where it says something, and "$0.00012" for less than a tenth of a cent. */
export function dollarWords(usd: number): string {
  const places = usd > 0 && usd < 0.001 ? { maximumSignificantDigits: 2 } : { minimumFractionDigits: 2, maximumFractionDigits: 3 };
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", ...places }).format(usd);
}

/** An amount held in credits, as a sentence says it: "42 credits", or "$0.42" where the owner pays. */
export function amountWords(credits: number, rule: Pick<MarkupRule, "creditsPerUsd" | "inDollars">): string {
  if (rule.inDollars) return dollarWords(credits / rule.creditsPerUsd);
  return credits === 1 ? "1 credit" : `${credits} credits`;
}

/** What an app's cost is multiplied by: its own markup, then its model's when it is one size of it, then everyone's. */
export function markupFor(app: string, rule: Pick<MarkupRule, "default" | "perApp">): number {
  return rule.perApp?.[app] ?? rule.perApp?.[modelOf(app)] ?? rule.default;
}

/**
 * Dollars held in credits where the owner pays. Nobody buys credits there, so there is nothing to round to: a credit
 * is only how a dollar amount is carried, and $0.024 is 2.4 of them.
 */
const exactCredits = (usd: number, { creditsPerUsd }: Pick<MarkupRule, "creditsPerUsd">): number => Number((usd * creditsPerUsd).toFixed(4));

/** A retail price: wholesale cost in USD, marked up, converted to credits and rounded up. Exact where the owner pays. */
export function creditsFor(wholesaleUsd: number, app: string, rule: MarkupRule): number {
  if (rule.inDollars) return exactCredits(wholesaleUsd * markupFor(app, rule), rule);
  return Math.ceil(wholesaleUsd * markupFor(app, rule) * rule.creditsPerUsd - 1e-9);
}

/** What a dollar of the network's work is worth to whoever pays with a balance: more than a dollar where the markup is kept back. */
export const retailRate = (rule: Pick<MarkupRule, "default" | "keptBack">): number => (rule.keptBack ? rule.default : 1);

/** What credits add to the balance the engine keeps, in dollars to six places. Rounded up, so that they are all there. */
export const wholesaleOf = (credits: number, rule: MarkupRule): string => (Math.ceil((credits / rule.creditsPerUsd / retailRate(rule)) * 1e6 - 1e-6) / 1e6).toFixed(6);

/** What leaves the balance for a price the network asks. The engine debits that price, and a markup is in it only where it was kept back. */
export const debitedCredits = (usd: number, rule: MarkupRule): number => (rule.inDollars ? exactCredits(usd, rule) : Math.max(0, Math.ceil(usd * retailRate(rule) * rule.creditsPerUsd - 1e-9)));

/**
 * A fee the engine has settled, as the price it was asked at. A fee is paid in ether and turned back into dollars, so a
 * fixed $0.02 ends as $0.02002: it is read to a tenth of a cent, unless the whole fee is less than a cent.
 */
export const settledUsd = (usd: number): number => (usd >= 0.01 ? Number(usd.toFixed(3)) : usd);

/** A settled fee as the person was charged it: rounded as the quote was, so that a fixed price is charged as it was quoted. */
export const settledCredits = (usd: number, rule: MarkupRule): number => debitedCredits(settledUsd(usd), rule);

/**
 * Credits for a top-up of the user's own amount: the rate of the largest pack it reaches, so an
 * amount between packs never beats buying the packs, and the base rate below the smallest pack.
 */
export function topUpCredits(amountUsd: number, packs: ReadonlyArray<CreditPack>, creditsPerUsd: number): number {
  const reached = packs
    .filter((pack) => pack.active && Number(pack.price.amount) > 0 && Number(pack.price.amount) <= amountUsd)
    .sort((a, b) => Number(b.price.amount) - Number(a.price.amount))[0];
  const rate = reached ? reached.credits / Number(reached.price.amount) : creditsPerUsd;
  return Math.floor(amountUsd * rate + 1e-9);
}

/** A user's credit balance is their allocation's available amount, at the instance's rate: whole credits, or exact where the owner pays. */
export function balanceInCredits(allocation: Pick<Allocation, "available">, rule: MarkupRule): number {
  const usd = Number(allocation.available.amount);
  return Math.max(0, rule.inDollars ? exactCredits(usd, rule) : Math.floor(usd * retailRate(rule) * rule.creditsPerUsd + 1e-9));
}

/** Whether a value can name one addition of money: 1 to 200 printable characters, as the engine takes them. */
export function isOperationRef(value: unknown): value is string {
  return typeof value === "string" && /^[\x21-\x7e]{1,200}$/.test(value);
}

/**
 * Money was asked to move and nobody knows whether it did: no answer came, or the one that came doesn't say.
 * Safe to try again with the same reference, and only with that one.
 */
export class OutcomeUnknown extends Error {
  readonly operationRef: string;

  constructor(operationRef: string) {
    super("It isn't known yet whether this went through. Repeat it with the same operation reference: it is added once.");
    this.name = "OutcomeUnknown";
    this.operationRef = operationRef;
  }
}
