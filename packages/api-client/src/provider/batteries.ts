import type { EngineConfig } from "../live/engine";
import { EngineError } from "../live/engine";
import type { TenantGrant } from "../operator/types";
import type { Allowance } from "../types";
import { createCards } from "./cards";
import {
  OutcomeUnknown,
  UnsupportedByProvider,
  type Allocation,
  type Grant,
  type Money,
  type PaymentProvider,
} from "./types";

/** Two decimal amounts added exactly, as the engine writes them: digits, with or without a fraction. */
function addAmounts(a: string, b: string): string {
  const places = Math.max(a.split(".")[1]?.length ?? 0, b.split(".")[1]?.length ?? 0);
  const scaled = (value: string) => {
    const [whole = "0", fraction = ""] = value.split(".");
    return BigInt(whole + fraction.padEnd(places, "0"));
  };
  const digits = (scaled(a) + scaled(b)).toString().padStart(places + 1, "0");
  return places === 0 ? digits : `${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

/** The engine gives Batteries 30 seconds to answer, so a call that moves money waits longer than that for the engine. */
const MONEY_TIMEOUT_MS = 35_000;

/** The engine's `code` for a refusal, which only some refusals carry. */
function refusalCode(body: unknown): string | null {
  return typeof body === "object" && body !== null && "code" in body && typeof body.code === "string" ? body.code : null;
}

/**
 * Clearinghouse Batteries, reached through the engine. It is a budget ledger: the tenant's one grant and
 * its allocations are live; it has no users, plans, credit packs or invoices, and says so.
 * `reader` is the auditor token, for reads. `admin` is the tenant admin token, which divides the grant
 * among people. `clearinghouse` is the clearinghouse admin token, the only kind that can enlarge the
 * grant; without it the grant is topped up on the host. `cardsUrl` is the clearinghouse's card payment service, where it
 * has one.
 */
export function createBatteriesProvider(engine: { url: string; reader?: string; admin?: string; clearinghouse?: string; cardsUrl?: string }): PaymentProvider {
  const unsupported = (operation: string) => async (): Promise<never> => {
    throw new UnsupportedByProvider("Clearinghouse Batteries", operation);
  };
  const call = async <T>(method: "GET" | "POST", path: string, token: string | undefined, body?: unknown, timeoutMs = 8000): Promise<T> => {
    const config: EngineConfig = { url: engine.url, ...(token ? { token } : {}) };
    const response = await fetch(new URL(path, config.url), {
      method,
      headers: { ...(config.token ? { Authorization: `Bearer ${config.token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      const code = refusalCode(await response.json().catch(() => null));
      throw new EngineError(response.status, `Engine answered ${response.status} for ${method} ${path}`, code);
    }
    // A write that returns nothing answers 204.
    return (response.status === 204 ? undefined : await response.json()) as T;
  };
  const zero = (currency: string): Money => ({ amount: "0", currency });
  // A tenant has one grant, so the tenant's id is the grant's. The engine does not say when it was made.
  const toGrant = (grant: TenantGrant): Grant => ({
    id: grant.tenant_id,
    label: grant.name,
    funded: grant.total,
    allocated: { amount: addAmounts(grant.spent.amount, grant.allocated_unspent.amount), currency: grant.total.currency },
    spent: grant.spent,
    created_at: null,
  });
  const readGrant = async () => toGrant(await call<TenantGrant>("GET", "/v1/clearinghouse/grant", engine.reader));
  const statusOf = (value: string): Allocation["status"] => (value === "paused" || value === "revoked" ? value : "active");
  // A tenant's own routes name no tenant: the engine acts on the tenant of the credential.
  const allocationPath = (userId: string) => `/v1/clearinghouse/actors/${encodeURIComponent(userId)}/allocation`;
  const input = (amount: Money) => ({ amount: amount.amount, currency: amount.currency });
  /**
   * Adds money once per reference, then reads what it was added to. Only an engine that answered and refused
   * is known to have added nothing. A read that fails after the money moved is as unknown as a lost answer.
   */
  const addOnce = async <T>(path: string, token: string | undefined, amount: Money, operationRef: string, read: () => Promise<T>): Promise<T> => {
    try {
      await call("POST", path, token, { amount: input(amount), operation_ref: operationRef }, MONEY_TIMEOUT_MS);
    } catch (error) {
      if (error instanceof EngineError && error.status < 500 && error.status !== 408 && error.code !== "operation_in_progress") throw error;
      throw new OutcomeUnknown(operationRef);
    }
    try {
      return await read();
    } catch {
      throw new OutcomeUnknown(operationRef);
    }
  };
  const readAllocation = async (userId: string): Promise<Allocation | null> => {
    try {
      const allowance = await call<Allowance>("GET", `/v1/allowance?actor_id=${encodeURIComponent(userId)}`, engine.reader);
      const currency = allowance.available?.currency ?? allowance.granted?.currency ?? "USD";
      return {
        id: allowance.allocation_id,
        grant_id: "",
        user_id: userId,
        status: statusOf(allowance.status),
        granted: allowance.granted ?? zero(currency),
        spent: allowance.spent ?? zero(currency),
        available: allowance.available ?? zero(currency),
      };
    } catch (error) {
      if (error instanceof EngineError && error.status === 404) return null;
      throw error;
    }
  };

  return {
    id: "batteries",
    name: "Clearinghouse Batteries",
    features: { users: false, grants: true, create_grants: false, fund_grants: Boolean(engine.clearinghouse), fund_by_card: Boolean(engine.cardsUrl && engine.reader), plans: false, allowances: false, credit_packs: false, custom_top_up: false, invoices: false, oidc: false, workspaces: false, customers: false },

    identity: {
      listUsers: unsupported("listing users"),
      getUser: unsupported("reading a user"),
      // Batteries keeps no users. Someone it has given an allocation to has been here before.
      isKnown: async (userId) => (await readAllocation(userId)) !== null,
      setUserStatus: unsupported("changing a user's status"),
      setUserRole: unsupported("roles"),
      deleteUser: unsupported("deleting a user (engine question Q14)"),
    },

    budgets: {
      async listGrants() {
        return [await readGrant()];
      },
      createGrant: unsupported("creating a grant (an instance has one, made when its engine is set up)"),
      async fundGrant(id, amount, operationRef) {
        if (!engine.clearinghouse) throw new UnsupportedByProvider("Clearinghouse Batteries", "topping up the grant from here (it needs a clearinghouse admin token; top it up on the host)");
        return addOnce(`/v1/clearinghouse/tenants/${encodeURIComponent(id)}/grant/top-up`, engine.clearinghouse, amount, operationRef, readGrant);
      },
      getAllocation: readAllocation,
      // A second allotment is refused (`already_allotted`), so a fresh reference can't give it twice.
      // The allocation is drawn from the tenant's grant, the only one there is, so the grant is not named.
      async provisionAllocation({ userId, amount }) {
        await call("POST", allocationPath(userId), engine.admin, { amount: input(amount), operation_ref: crypto.randomUUID() });
        return (await readAllocation(userId)) as Allocation;
      },
      async topUpAllocation(userId, amount, operationRef) {
        return addOnce(`${allocationPath(userId)}/top-up`, engine.admin, amount, operationRef, async () => (await readAllocation(userId)) as Allocation);
      },
      async closeAllocation(userId) {
        await call("POST", `${allocationPath(userId)}/revoke`, engine.admin);
      },
    },

    cards: engine.cardsUrl && engine.reader
      ? createCards({ url: engine.cardsUrl, token: engine.reader })
      : { limits: unsupported("card payments"), start: unsupported("card payments"), read: unsupported("card payments") },

    plans: {
      async listPlans() {
        return [];
      },
      createPlan: unsupported("plans"),
      updatePlan: unsupported("plans"),
      async getUserPlan() {
        return null;
      },
      assignPlan: unsupported("plans"),
      async listCreditPacks() {
        return [];
      },
      createCreditPack: unsupported("credit packs"),
      updateCreditPack: unsupported("credit packs"),
      async getTopUpRange() {
        return { enabled: false, min: zero("USD"), max: zero("USD") };
      },
      updateTopUpRange: unsupported("top-ups of the user's own amount"),
    },

    usage: {
      listUsage: unsupported("per-user usage (read job costs from the engine instead)"),
      getUsageSummary: unsupported("usage summaries (read /v1/costs/summary from the engine instead)"),
      getUsageByMember: unsupported("usage by member"),
    },

    // The record of whose customer someone is is what the clearinghouse lacks (H18). Reads answer "none".
    customers: {
      async list() {
        return [];
      },
      async get() {
        return null;
      },
      upsert: unsupported("customers"),
      setStatus: unsupported("customers"),
      setLimit: unsupported("customers"),
      async listUsage() {
        return [];
      },
      async listKeys() {
        return [];
      },
      createKey: unsupported("customers"),
      revokeKey: unsupported("customers"),
    },

    // Batteries has no users, so nobody to belong to anything. Reads answer "none" so a screen can ask.
    workspaces: {
      async list() {
        return [];
      },
      async listForUser() {
        return [];
      },
      async openFor() {
        return [];
      },
      async get() {
        return null;
      },
      create: unsupported("workspaces"),
      rename: unsupported("workspaces"),
      setStatus: unsupported("workspaces"),
      async listMembers() {
        return [];
      },
      setMemberRole: unsupported("workspaces"),
      seat: unsupported("workspaces"),
      removeMember: unsupported("workspaces"),
      transferOwnership: unsupported("workspaces"),
      async listInvitations() {
        return [];
      },
      async listInvitationsForUser() {
        return [];
      },
      async getInvitation() {
        return null;
      },
      invite: unsupported("workspaces"),
      revokeInvitation: unsupported("workspaces"),
      acceptInvitation: unsupported("workspaces"),
      declineInvitation: unsupported("workspaces"),
    },
  };
}
