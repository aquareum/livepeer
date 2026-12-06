"use server";

import { OPERATOR_ROLES } from "@livepeer/api-client";
import type { NewOperatorInvitation, OperatorRole, OperatorTeam, AccessKey, BillingSettings, CharacterReport, CapabilitySetting, CreditPack, EngineJob, Grant, IssuableKeyKind, NewAccounts, PersonApiKey, OperatorJobDetail, OperatorPhone, Payment, Plan, TopUpRange } from "@livepeer/api-client";
import { EngineError, OutcomeUnknown, PersonInvitationRefused, isOperationRef, type NewPersonInvitation } from "@livepeer/api-client";
import { UNCONFIRMED_ADDITION, type AddMoneyResult, type CapabilityRow, type InstanceSettings, type CancelJobResult, type PersonInvitationRow } from "@livepeer/operator-console";
import { revalidatePath } from "next/cache";

import { clearSession } from "../auth/session";
import type { Session } from "../auth/types";
import { holdApiKeys } from "../api-keys";
import { browserSessions } from "../browser-sessions";
import { holdCharacters } from "../characters";
import { instance } from "../instance";
import { afterLeavingTeam } from "../surfaces";
import { devices } from "../devices";
import { moderation } from "../moderation";
import { operatorAudit, operatorDevices } from "../operator-devices";
import { TEAM_REFUSALS, teamManagement } from "../operators/manage";
import { capabilityRows } from "./capability-rows";
import { operatorApi, requireOperator } from "./client";
import { personInvitationRows } from "./invitations";
import { reportsForConsole } from "./reports";
import { currentSettings, resetSettings, saveSettings } from "./settings";
import { settingsStore } from "./settings-store";

const usd = (amount: number) => ({ amount: amount.toFixed(2), currency: "USD" });

/** Turns an engine refusal into something an operator can act on. */
function explain(error: unknown): string {
  if (error instanceof EngineError && (error.status === 401 || error.status === 403)) {
    return "The engine refused this with the configured admin token. ENGINE_ADMIN_TOKEN must be an admin key; see System.";
  }
  return error instanceof Error && error.message ? error.message : "That didn't go through. Nothing was changed.";
}

/**
 * Adds money, and answers with the reason when it doesn't go through: an error thrown from an action loses its
 * words in production, and here they decide whether trying again is safe. `operationRef` is the page's own
 * reference for this one addition, so trying again can't add it twice.
 */
async function addMoney<T>(amountUsd: number, operationRef: string, add: (amount: { amount: string; currency: string }) => Promise<T>): Promise<AddMoneyResult<T>> {
  if (!isOperationRef(operationRef)) return { ok: false, error: "That addition can't be identified. Reload the page and try again." };
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) return { ok: false, error: "The amount has to be more than nothing." };
  try {
    return { ok: true, value: await add(usd(amountUsd)) };
  } catch (error) {
    if (error instanceof OutcomeUnknown) return { ok: false, error: UNCONFIRMED_ADDITION };
    // The one refusal of a top-up the engine gives no code for.
    if (error instanceof EngineError && error.status === 409 && error.code === null) return { ok: false, error: "The grant doesn't have that much left to give out. Nothing was added." };
    if (error instanceof EngineError && error.status !== 401 && error.status !== 403) return { ok: false, error: `The engine refused this (${error.code ?? error.status}). Nothing was added.` };
    return { ok: false, error: explain(error) };
  }
}

export async function retryJobAction(id: string): Promise<EngineJob | null> {
  return (await (await operatorApi("retry_job")).retryJob(id)).data;
}

/** Ends a job that is still waiting. One a runner has taken is handed back as it now is. */
export async function cancelJobAction(id: string): Promise<CancelJobResult> {
  try {
    return { ok: true, ...(await (await operatorApi("cancel_job")).cancelJob(id)).data };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
}

/** A read: what a job's row opens to. */
export async function readJobDetailAction(id: string): Promise<OperatorJobDetail> {
  return (await (await operatorApi()).getJobDetail(id)).data;
}

export async function setUserStatusAction(actorId: string, status: "active" | "paused"): Promise<void> {
  try {
    await (await operatorApi("suspend_account")).setActorStatus(actorId, status);
  } catch (error) {
    throw new Error(explain(error));
  }
  // A suspended user's apps and browsers sign out on their next request, and so does the console on any phone of theirs.
  if (status === "paused") {
    await devices().revokeAll(actorId);
    await browserSessions().endAll(actorId);
    await operatorDevices().revokeUser(actorId, "suspended");
  }
  // Their API keys stop while they are suspended, and work again once they are resumed.
  await holdApiKeys(actorId, status === "paused");
  // What they shared is hidden from everyone else for as long.
  await holdCharacters(actorId, status === "paused");
  revalidatePath("/operator/users", "layout");
}

export async function assignPlanAction(userId: string, planId: string | null): Promise<void> {
  await (await operatorApi("adjust_account")).provider.plans.assignPlan(userId, planId);
  revalidatePath("/operator/users", "layout");
}

export async function topUpUserAction(userId: string, amountUsd: number, operationRef: string): Promise<AddMoneyResult> {
  const { budgets } = (await operatorApi("adjust_account")).provider;
  const result = await addMoney(amountUsd, operationRef, (amount) => budgets.topUpAllocation(userId, amount, operationRef));
  // Also after a try whose outcome isn't known: the page then shows what the account really holds.
  revalidatePath("/operator/users", "layout");
  return result.ok ? { ok: true, value: undefined } : result;
}

/** Suspends or resumes a workspace. Its members stay signed in and keep their own accounts. */
export async function setWorkspaceStatusAction(workspaceId: string, status: "active" | "paused"): Promise<void> {
  try {
    await (await operatorApi("suspend_account")).setWorkspaceStatus(workspaceId, status);
  } catch (error) {
    throw new Error(explain(error));
  }
  revalidatePath("/operator/workspaces", "layout");
}

/** A workspace is an account like a person's: its plan is assigned the same way. */
export async function assignWorkspacePlanAction(workspaceId: string, planId: string | null): Promise<void> {
  await (await operatorApi("adjust_account")).provider.plans.assignPlan(workspaceId, planId);
  revalidatePath("/operator/workspaces", "layout");
}

export async function topUpWorkspaceAction(workspaceId: string, amountUsd: number, operationRef: string): Promise<AddMoneyResult> {
  const { budgets } = (await operatorApi("adjust_account")).provider;
  const result = await addMoney(amountUsd, operationRef, (amount) => budgets.topUpAllocation(workspaceId, amount, operationRef));
  revalidatePath("/operator/workspaces", "layout");
  return result.ok ? { ok: true, value: undefined } : result;
}

export async function savePlanAction(id: string | null, input: Omit<Plan, "id">): Promise<Plan> {
  const { plans } = (await operatorApi("set_pricing")).provider;
  return id ? plans.updatePlan(id, input) : plans.createPlan(input);
}

export async function saveCreditPackAction(id: string | null, input: Omit<CreditPack, "id">): Promise<{ ok: true; packs: CreditPack[] } | { ok: false; error: string }> {
  try {
    const { plans } = (await operatorApi("set_pricing")).provider;
    await (id ? plans.updateCreditPack(id, input) : plans.createCreditPack(input));
    // Highlighting one pack takes the highlight off the others, so the whole list comes back.
    return { ok: true, packs: await plans.listCreditPacks() };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
}

export async function saveTopUpRangeAction(range: TopUpRange): Promise<{ ok: true; range: TopUpRange } | { ok: false; error: string }> {
  try {
    return { ok: true, range: await (await operatorApi("set_pricing")).provider.plans.updateTopUpRange(range) };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
}

export async function updateBillingAction(patch: Partial<BillingSettings>): Promise<BillingSettings> {
  return (await (await operatorApi("set_pricing")).updateBillingSettings(patch)).data;
}

export async function refundPaymentAction(id: string): Promise<Payment | null> {
  return (await (await operatorApi("adjust_account")).refundPayment(id)).data;
}

export async function createGrantAction(input: { label: string; amountUsd: number }): Promise<Grant> {
  try {
    return await (await operatorApi("manage_grants")).provider.budgets.createGrant({ label: input.label, amount: usd(input.amountUsd) });
  } catch (error) {
    throw new Error(explain(error));
  }
}

export async function fundGrantAction(id: string, amountUsd: number, operationRef: string): Promise<AddMoneyResult<Grant>> {
  const { budgets } = (await operatorApi("manage_grants")).provider;
  return addMoney(amountUsd, operationRef, (amount) => budgets.fundGrant(id, amount, operationRef));
}

/**
 * Chooses the grant new accounts start from and what each one gets. From then on a person who signs in for the
 * first time is given that allowance and an engine key of their own, with nobody making either by hand.
 */
export async function setNewAccountsAction(input: { grantId: string; allowanceUsd: number }): Promise<NewAccounts> {
  const { provider } = await operatorApi("manage_grants");
  if (!Number.isFinite(input.allowanceUsd) || input.allowanceUsd <= 0) throw new Error("The allowance has to be more than nothing.");
  let grants;
  try {
    grants = await provider.budgets.listGrants();
  } catch (error) {
    throw new Error(explain(error));
  }
  if (!grants.some((grant) => grant.id === input.grantId)) throw new Error("That grant isn't on the engine any more. Nothing was changed.");
  const start: NewAccounts = { grantId: input.grantId, allowance: usd(input.allowanceUsd) };
  await settingsStore().saveNewAccounts(start);
  revalidatePath("/operator/grants");
  return start;
}

/** Switching a capability on or off is a member's to do; its markup and where it appears are pricing, an owner's. */
export async function updateCapabilityAction(app: string, patch: Partial<Omit<CapabilitySetting, "app">>): Promise<CapabilitySetting> {
  const onlySwitches = Object.keys(patch).every((key) => key === "enabled");
  return (await (await operatorApi(onlySwitches ? "switch_capability" : "set_pricing")).updateCapabilitySetting(app, patch)).data;
}

export async function setOperatorBlockedAction(orchestratorUrl: string, blocked: boolean): Promise<boolean> {
  return (await (await operatorApi("block_compute")).setComputeOperatorBlocked(orchestratorUrl, blocked)).data;
}

/** `confirmed` is the owner having typed their confirmation that switching off keeping conversations deletes them. */
export async function saveInstanceSettingsAction(settings: InstanceSettings, confirmed = false): Promise<{ ok: true } | { ok: false; error: string }> {
  await operatorApi("change_settings");
  const result = await saveSettings(settings, confirmed);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Forgets what the Settings page saved, and answers with the settings the instance was deployed with. */
export async function resetInstanceSettingsAction(confirmed = false): Promise<InstanceSettings> {
  await operatorApi("change_settings");
  await resetSettings("settings", confirmed);
  revalidatePath("/", "layout");
  return (await currentSettings()).settings;
}

/** Puts every capability back as the instance was deployed with it, and answers with the page's rows as they then are. */
export async function resetCapabilitiesAction(): Promise<CapabilityRow[]> {
  await (await operatorApi("set_pricing")).resetCapabilitySettings();
  revalidatePath("/", "layout");
  // A new client: it reads the config as it is now, where the one that reset still holds what it started with.
  return (await capabilityRows(await operatorApi("set_pricing"))).rows;
}

export async function issueKeyAction(input: { actor_id: string; label: string; kind: IssuableKeyKind }): Promise<{ key: AccessKey; token: string | null } | { error: string }> {
  try {
    return (await (await operatorApi("manage_keys")).issueAccessKey(input)).data;
  } catch (error) {
    return { error: explain(error) };
  }
}

export async function revokeKeyAction(keyId: string): Promise<AccessKey | null> {
  return (await (await operatorApi("manage_keys")).revokeAccessKey(keyId)).data;
}

/** Revokes an API key someone made on the Developers page. Null when there is no such key. */
export async function revokePersonApiKeyAction(id: string): Promise<PersonApiKey | null> {
  const revoked = (await (await operatorApi("manage_keys")).revokePersonApiKey(id)).data;
  revalidatePath("/operator/users", "layout");
  return revoked;
}

/** What a change to the links for new people answers with: the links as they now are, or why nothing changed. */
export type InvitationsResult = { ok: true; invitations: PersonInvitationRow[]; made?: NewPersonInvitation } | { ok: false; error: string };

/**
 * Makes a link that admits new people as ordinary users (`docs/developer-only-instance.md`, S10). The link
 * is in the answer and nowhere else afterwards.
 */
export async function createPersonInvitationAction(input: { label: string; maxUses: number; expiresAt: string | null }): Promise<InvitationsResult> {
  const { session } = await requireOperator("invite_people");
  const client = await operatorApi("invite_people");
  try {
    const made = (await client.createPersonInvitation({ label: String(input.label ?? ""), maxUses: Number(input.maxUses), expiresAt: typeof input.expiresAt === "string" ? input.expiresAt : undefined, by: session.userId })).data;
    await operatorAudit().write("change", actorOf(session), { operation: "operator_create_person_invitation", target: made.id, detail: `${made.max_uses}` });
    revalidatePath("/operator/users");
    return { ok: true, invitations: await personInvitationRows(client), made };
  } catch (error) {
    if (error instanceof PersonInvitationRefused) return { ok: false, error: error.message };
    throw error;
  }
}

/** Withdraws a link for new people. People who already came through it keep their accounts. */
export async function revokePersonInvitationAction(id: string): Promise<InvitationsResult> {
  const { session } = await requireOperator("invite_people");
  const client = await operatorApi("invite_people");
  if ((await client.revokePersonInvitation(String(id))).data) await operatorAudit().write("change", actorOf(session), { operation: "operator_revoke_person_invitation", target: String(id), detail: "revoked" });
  revalidatePath("/operator/users");
  return { ok: true, invitations: await personInvitationRows(client) };
}

/** The operator's decision on a report; answers with every report, as the queue shows them. */
export async function resolveReportAction(id: string, outcome: "dismissed" | "hidden"): Promise<CharacterReport[]> {
  await requireOperator("resolve_report");
  await moderation().resolve(id, outcome);
  return reportsForConsole();
}

/** The signed-in operator, as the audit log names whoever did something from the web console. */
const actorOf = (session: Session) => ({ userId: session.userId, name: session.name, deviceId: null, deviceName: null });

/** Revokes one operator phone: anyone their own, an owner anyone's. Answers with the phones still enrolled. */
export async function revokeOperatorPhoneAction(id: string): Promise<OperatorPhone[]> {
  const { session } = await requireOperator();
  const phone = (await operatorDevices().list()).find((entry) => entry.id === id);
  if (phone && phone.user_id !== session.userId) await requireOperator("manage_team");
  await operatorDevices().revoke(id, actorOf(session));
  revalidatePath("/operator", "layout");
  return operatorDevices().list();
}

/** Revokes every operator phone; answers with the phones still enrolled. */
export async function revokeAllOperatorPhonesAction(): Promise<OperatorPhone[]> {
  const { session } = await requireOperator("manage_team");
  await operatorDevices().revokeAll(actorOf(session));
  revalidatePath("/operator", "layout");
  return operatorDevices().list();
}

/**
 * Closes the notice that these phones were added, for the operator who asked and nobody else. The phones stay
 * marked on System until they are two days old.
 */
/** The operator has System open, where new phones are listed and tagged: its dot has done its job. Their own, so any role. */
export async function seeNewPhonesAction(): Promise<void> {
  const { session } = await requireOperator();
  await operatorDevices().seeNewPhones(session.userId);
  revalidatePath("/operator", "layout");
}

/** Closes the notice for the operator who asked. Their own, so any role. */
export async function dismissNewPhonesAction(phoneIds: string[]): Promise<void> {
  const { session } = await requireOperator();
  const ids = Array.isArray(phoneIds) ? phoneIds.filter((id): id is string => typeof id === "string").slice(0, 100) : [];
  await operatorDevices().dismissNewPhones(session.userId, ids);
  revalidatePath("/operator", "layout");
}

/** What a change to the team answers with: the team as it now is, or why nothing changed. */
export type TeamResult = { ok: true; team: OperatorTeam } | { ok: false; error: string };

const teamNow = async (role: OperatorRole): Promise<TeamResult> => ({ ok: true, team: await teamManagement().view(role) });

/** Makes an invitation to the team. Its link is in the answer and nowhere else afterwards. */
export async function inviteOperatorAction(role: OperatorRole): Promise<{ ok: true; invitation: NewOperatorInvitation; team: OperatorTeam } | { ok: false; error: string }> {
  const standing = await requireOperator("manage_team");
  if (!OPERATOR_ROLES.includes(role)) return { ok: false, error: "Choose a role for the invitation." };
  const invitation = await teamManagement().invite(actorOf(standing.session), role);
  revalidatePath("/operator/team");
  return { ok: true, invitation, team: await teamManagement().view(standing.role) };
}

export async function revokeInvitationAction(id: string): Promise<TeamResult> {
  const standing = await requireOperator("manage_team");
  await teamManagement().revokeInvitation(actorOf(standing.session), id);
  revalidatePath("/operator/team");
  return teamNow(standing.role);
}

export async function setOperatorRoleAction(userId: string, role: OperatorRole): Promise<TeamResult> {
  const standing = await requireOperator("manage_team");
  if (!OPERATOR_ROLES.includes(role)) return { ok: false, error: "Choose a role." };
  const change = await teamManagement().setRole(actorOf(standing.session), userId, role);
  if (change !== "done") return { ok: false, error: TEAM_REFUSALS[change] };
  revalidatePath("/operator", "layout");
  // Their own role may be the one that changed.
  return teamNow((await requireOperator()).role);
}

/**
 * Takes someone off the team: an owner anyone, and anyone themselves. Whoever leaves has no console to come
 * back to, so the answer for them is only that it is done.
 */
export async function removeOperatorAction(userId: string): Promise<TeamResult | { ok: true; left: true }> {
  const standing = await requireOperator();
  const leaving = userId === standing.session.userId;
  if (!leaving) await requireOperator("manage_team");
  const change = await teamManagement().remove(actorOf(standing.session), userId);
  if (change !== "done") return { ok: false, error: TEAM_REFUSALS[change] };
  revalidatePath("/operator", "layout");
  if (!leaving) return teamNow(standing.role);
  // With no user app and no developer console there is nothing left for them to open, so leaving also signs them out.
  if (afterLeavingTeam((await instance()).surfaces) === null) await clearSession();
  return { ok: true, left: true };
}
