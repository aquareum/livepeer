"use server";

import { OPERATOR_ROLES, PROPOSALS, buyerContact, madeInPublic, proposalInPublic, readClearinghouseFunds } from "@livepeer/api-client";
import type { KeyNoticesState, UpdateProgress, NewOperatorInvitation, NoticeResult, OperatorRole, OperatorTeam, AccessKey, BillingSettings, BuyerChecks, BuyerContact, EthQuote, CapabilitySetting, CardPayment, ClearinghouseFunds, ClearinghouseTakingBack, ClearinghouseSetup, EthTopUp, CreditPack, Grant, IssuableKeyKind, NewAccounts, PersonApiKey, OperatorJobDetail, OperatorPhone, Payment, Plan, TopUpRange, AgentPermission, TeamAgent, TeamAgentKeyDays, TrustedApp } from "@livepeer/api-client";
import type { Customer, CustomerKey, KeyRules } from "@livepeer/api-client";
import type { KeyTerms, SharedKeyRow, TypedKeyRules } from "@livepeer/user-app";
import { ApiKeyRefused, PersonInvitationRefused, type NewPersonInvitation } from "@livepeer/api-client";
import { type AddMoneyResult, type ChangeOutcome, type CapabilityRow, type CustomerChanged, type InstanceSettings, type CancelJobResult, type EmailAlertsChanged, type PersonInvitationRow, type ReportQueue, type DestinationAdded, type DestinationsChanged } from "@livepeer/console";
import { browserLabel } from "@livepeer/ui/browser-label";
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { clearSession } from "../auth/session";
import type { Session } from "../auth/types";
import { alertEmails, alertWebhooks } from "../alerts";
import { consoleChat } from "../console-chat";
import { CHANGE_ANSWERED, changeIn } from "../console-chat/offered";
import { limitFrom } from "../agents/limit";
import { api } from "../api";
import { instance } from "../instance";
import { moneyShown } from "../money";
import { afterLeavingTeam } from "../surfaces";
import { moderation, resultReports } from "../moderation";
import { operatorAudit, operatorDevices } from "../operator-devices";
import { agentFindings } from "../team-agents/findings";
import { operators } from "../operators";
import { TEAM_REFUSALS, takeOut, teamManagement } from "../operators/manage";
import { kindsOf, ownEmail, teamDestinations } from "./alert-views";
import { capabilityRows } from "./capability-rows";
import { addMoney, carryOut, explain, setAccountStatus } from "./carry-out";
import { readCardPayment, startCardPayment } from "./cards";
import { change, finishPausedChange, type AskAgain } from "./change";
import { arbitrum, buyEth, chooseFirstLimit, chooseTopUp, ownClearinghouse, readTakingBack, readTopUp, startPayments, takeEthBack } from "./clearinghouse";
import { buildOperatorClient, operatorApi, requireOperator } from "./client";
import { ethSeller, toBuy } from "./eth-seller";
import { forgetStanding } from "./funding";
import { passkeyAddress, passkeys, type Passkey } from "../passkeys";
import { pausedChanges } from "./paused-changes";
import { agentKeyDays, agentPermissions } from "../public-api/operations";
import { DestinationRefused, addDestination, removeDestination } from "../webhook";
import { SERVICE_NAMES, type WebhookService } from "../webhook/settings";
import { TeamAgentRefused, teamAgents } from "../team-agents";
import { TrustedAppRefused, trustedApps } from "../agents/trusted";
import { newAccountsChosen } from "../builder-keys";
import { origin } from "../origin";
import { personInvitationRows } from "./invitations";
import { reportsForConsole } from "./reports";
import { FAILED, noteDetail } from "../operator-devices/recording";
import { currentSettings, resetSettings, saveSettings, settingsChange } from "./settings";
import { settingsStore } from "./settings-store";
import { sharedKeyRows } from "./shared-keys";
import { userRows } from "./users";
import { companyWorkspace, companyWorkspaces, partOf, seatTeam, workspaceStore } from "../workspaces";

const usd = (amount: number) => ({ amount: amount.toFixed(2), currency: "USD" });
/** An amount as an operator reads it. */
const dollars = (amount: number) => `$${amount.toFixed(2)}`;

/** What the rules for everyone's keys were set to, for the console's record. */
function keyRulesSaid({ month, inDollars, maxDays, models }: TypedKeyRules): string {
  const amount = month?.trim();
  const said = [
    month === null ? null : amount ? `up to ${inDollars ? `$${amount}` : `${amount} credits`} a month` : "no monthly limit",
    maxDays === null ? "any length" : `${maxDays} days at most`,
    models === null ? "every model" : `only ${models.join(", ")}`,
  ];
  return `Rules saved: ${said.filter((part) => part !== null).join("; ")}.`;
}

/** What changed about a model, for the console's record. */
function capabilityChange({ enabled, markup, ...rest }: Partial<Omit<CapabilitySetting, "app">>): string {
  const said = [
    enabled === undefined ? null : enabled ? "Switched on" : "Switched off",
    markup === undefined ? null : markup === null ? "Markup back to the instance's own" : `Markup ${markup}`,
    Object.keys(rest).length > 0 ? `Changed ${Object.keys(rest).join(", ").replace(/_/g, " ")}` : null,
  ].filter((part) => part !== null);
  return `${said.join(". ")}.`;
}

/** The refund's question as the Billing page first asked it, naming the amount and the person when the payment is still there. A read. */
async function refundQuestion(id: string): Promise<AskAgain> {
  const payment = (await (await operatorApi()).listPayments()).data.find((entry) => entry.id === id);
  return { title: payment ? `Refund ${dollars(Number(payment.amount.amount))} to ${payment.user_name}?` : "Refund this payment?", body: "The money goes back to the person who paid. This can't be undone.", confirm: "Refund" };
}

/** Ends a job that is still waiting. One a runner has taken is handed back as it now is. */
export const cancelJobAction = change("cancelJob", { doing: "Cancelling the job", done: "Job cancelled." }, async (id: string): Promise<CancelJobResult> => {
  try {
    return { ok: true, ...(await (await operatorApi("cancel_job")).cancelJob(id)).data };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

export const installUpdateAction = change("installUpdate", { doing: (version) => `Updating to ${version}`, done: (version) => `The update to ${version} has started.`, record: (version) => `Started the update to ${version}.` }, async (version: string, wait: boolean): Promise<{ ok: true; progress: UpdateProgress } | { ok: false; error: string }> => {
  try {
    return { ok: true, progress: (await (await operatorApi("install_update")).installUpdate(version, { wait })).data };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

export const cancelUpdateAction = change("cancelUpdate", { doing: "Cancelling the update", done: "Update cancelled." }, async (): Promise<{ ok: true; progress: UpdateProgress } | { ok: false; error: string }> => {
  try {
    const { data: progress } = await (await operatorApi("install_update")).cancelUpdate();
    return progress ? { ok: true, progress } : { ok: false, error: "It’s too late to cancel. The update is going in." };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

/** A read: how many videos and pictures an update that doesn't wait would lose. */
export async function countUpdateStopsAction(): Promise<number> {
  return (await (await operatorApi()).countUpdateStops()).data;
}

/** A read: what a job's row opens to. */
export async function readJobDetailAction(id: string): Promise<OperatorJobDetail> {
  return (await (await operatorApi()).getJobDetail(id)).data;
}

export const setUserStatusAction = change("setUserStatus", { doing: "Updating the account", done: (_id, status) => (status === "paused" ? "Account suspended." : "Account resumed.") }, async (actorId: string, status: "active" | "paused"): Promise<void> => {
  try {
    await setAccountStatus(await operatorApi("suspend_account"), actorId, status);
  } catch (error) {
    throw new Error(explain(error));
  }
  revalidatePath("/console/customers", "layout");
});

export const assignPlanAction = change("assignPlan", { doing: "Changing the plan", done: "Plan changed.", record: (_id, planId) => (planId ? `Plan changed to ${planId}.` : "Plan taken away.") }, async (userId: string, planId: string | null): Promise<void> => {
  await (await operatorApi("adjust_account")).provider.plans.assignPlan(userId, planId);
  revalidatePath("/console/customers", "layout");
});

export const topUpUserAction = change("topUpUser", { doing: (_id, amountUsd) => `Adding ${dollars(amountUsd)} of credit`, done: (_id, amountUsd) => `${dollars(amountUsd)} of credit added.` }, async (userId: string, amountUsd: number, operationRef: string): Promise<AddMoneyResult> => {
  const { budgets } = (await operatorApi("adjust_account")).provider;
  const result = await addMoney(amountUsd, operationRef, (amount) => budgets.topUpAllocation(userId, amount, operationRef));
  // Also after a try whose outcome isn't known: the page then shows what the account really holds.
  revalidatePath("/console/customers", "layout");
  return result.ok ? { ok: true, value: undefined } : result;
});

/** Suspends or resumes a workspace. Its members stay signed in and keep their own accounts. */
export const setWorkspaceStatusAction = change("setWorkspaceStatus", { doing: "Updating the workspace", done: (_id, status) => (status === "paused" ? "Workspace suspended." : "Workspace resumed.") }, async (workspaceId: string, status: "active" | "paused"): Promise<void> => {
  try {
    await (await operatorApi("suspend_account")).setWorkspaceStatus(workspaceId, status);
  } catch (error) {
    throw new Error(explain(error));
  }
  revalidatePath("/console", "layout");
});

/** A workspace is an account like a person's: its plan is assigned the same way. */
export const assignWorkspacePlanAction = change("assignWorkspacePlan", { doing: "Changing the plan", done: "Plan changed.", record: (_id, planId) => (planId ? `Plan changed to ${planId}.` : "Plan taken away.") }, async (workspaceId: string, planId: string | null): Promise<void> => {
  await (await operatorApi("adjust_account")).provider.plans.assignPlan(workspaceId, planId);
  revalidatePath("/console", "layout");
});

export const topUpWorkspaceAction = change("topUpWorkspace", { doing: (_id, amountUsd) => `Adding ${dollars(amountUsd)} of credit`, done: (_id, amountUsd) => `${dollars(amountUsd)} of credit added.` }, async (workspaceId: string, amountUsd: number, operationRef: string): Promise<AddMoneyResult> => {
  const { budgets } = (await operatorApi("adjust_account")).provider;
  const result = await addMoney(amountUsd, operationRef, (amount) => budgets.topUpAllocation(workspaceId, amount, operationRef));
  revalidatePath("/console", "layout");
  return result.ok ? { ok: true, value: undefined } : result;
});

export const savePlanAction = change("savePlan", { doing: "Saving the plan", done: "Plan saved.", record: (_id, input) => `Plan saved: ${input.name}.` }, async (id: string | null, input: Omit<Plan, "id">): Promise<Plan> => {
  const { plans } = (await operatorApi("set_pricing")).provider;
  return id ? plans.updatePlan(id, input) : plans.createPlan(input);
});

export const saveCreditPackAction = change("saveCreditPack", { doing: "Saving the credit pack", done: "Credit pack saved." }, async (id: string | null, input: Omit<CreditPack, "id">): Promise<{ ok: true; packs: CreditPack[] } | { ok: false; error: string }> => {
  try {
    const { plans } = (await operatorApi("set_pricing")).provider;
    await (id ? plans.updateCreditPack(id, input) : plans.createCreditPack(input));
    // Highlighting one pack takes the highlight off the others, so the whole list comes back.
    return { ok: true, packs: await plans.listCreditPacks() };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

export const saveTopUpRangeAction = change("saveTopUpRange", { doing: "Saving the top-up range", done: "Top-up range saved." }, async (range: TopUpRange): Promise<{ ok: true; range: TopUpRange } | { ok: false; error: string }> => {
  try {
    return { ok: true, range: await (await operatorApi("set_pricing")).provider.plans.updateTopUpRange(range) };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

export const updateBillingAction = change("updateBilling", { doing: "Saving billing", done: "Billing saved.", record: (patch) => `Billing saved: ${Object.keys(patch).join(", ").replace(/_/g, " ")}.` }, async (patch: Partial<BillingSettings>): Promise<BillingSettings> => {
  return (await (await operatorApi("set_pricing")).updateBillingSettings(patch)).data;
});

export const refundPaymentAction = change("refundPayment", { doing: "Refunding the payment", done: "Payment refunded.", again: refundQuestion }, async (id: string): Promise<Payment | null> => {
  return (await (await operatorApi("adjust_account")).refundPayment(id)).data;
});

/** Funding's figures and the sidebar's are read again, and not only the list the action answers for. */
function fundingChanged(): void {
  forgetStanding();
  revalidatePath("/console/funding");
}

export const createGrantAction = change("createGrant", { doing: (input) => `Adding a fund of ${dollars(input.amountUsd)}`, done: "Fund added.", record: (input) => `Fund added: ${input.label}, ${dollars(input.amountUsd)}.` }, async (input: { label: string; amountUsd: number }): Promise<Grant> => {
  try {
    const grant = await (await operatorApi("manage_grants")).provider.budgets.createGrant({ label: input.label, amount: usd(input.amountUsd) });
    fundingChanged();
    return grant;
  } catch (error) {
    throw new Error(explain(error));
  }
});

export const fundGrantAction = change("fundGrant", { doing: (_id, amountUsd) => `Adding ${dollars(amountUsd)} of funding`, done: (_id, amountUsd) => `${dollars(amountUsd)} of funding added.` }, async (id: string, amountUsd: number, operationRef: string): Promise<AddMoneyResult<Grant>> => {
  const { budgets } = (await operatorApi("manage_grants")).provider;
  const result = await addMoney(amountUsd, operationRef, (amount) => budgets.fundGrant(id, amount, operationRef));
  if (result.ok) fundingChanged();
  return result;
});

/** Chooses what jobs may spend to start with, and answers with the ETH to send for it. */
export const chooseFirstLimitAction = change("chooseFirstLimit", { doing: "Choosing the amount", done: (amountUsd) => `${dollars(amountUsd)} chosen to start with.` }, async (amountUsd: number): Promise<{ ok: true; setup: ClearinghouseSetup } | { ok: false; error: string }> => {
  await requireOperator("manage_grants");
  try {
    return { ok: true, setup: await chooseFirstLimit(amountUsd) };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

/** Works out the ETH for an amount to add, and starts looking out for it. Nothing is spent by asking. */
export const chooseTopUpAction = change("chooseTopUp", { doing: (amountUsd) => `Adding ${dollars(amountUsd)} of ETH`, done: "Press Add ETH again to see where to send it.", record: (amountUsd) => `Asked where to send ${dollars(amountUsd)} of ETH.` }, async (amountUsd: number): Promise<{ ok: true; topUp: EthTopUp } | { ok: false; error: string }> => {
  await requireOperator("manage_grants");
  try {
    return { ok: true, topUp: await chooseTopUp(amountUsd) };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

/** Where the ETH someone is adding has got to, asked every few seconds while they wait. */
export async function readTopUpAction(): Promise<EthTopUp | null> {
  await requireOperator("manage_grants");
  const topUp = await readTopUp();
  if (topUp?.step === "done" || topUp?.step === "reserve") fundingChanged();
  return topUp;
}

/** What buying an amount of ETH costs. Null when the seller doesn't say. A price, so an old sign-in may read it. */
export async function quoteEthAction(usd: number): Promise<EthQuote | null> {
  await requireOperator();
  return toBuy(usd) === usd ? ((await ethSeller()?.quote(usd).catch(() => null)) ?? null) : null;
}

/** Has the seller send a code to whoever is buying. Where it went isn't kept here. */
export async function sendBuyerCodeAction(contact: BuyerContact, typed: string): Promise<{ ok: true; check: string } | { ok: false; error: string }> {
  await requireOperator("manage_grants");
  const seller = ethSeller();
  const to = buyerContact(contact, typed);
  if (!seller || !to) return { ok: false, error: contact === "email" ? "Type your email address." : "Type a US phone number." };
  try {
    return { ok: true, check: await seller.sendCode(contact, to) };
  } catch {
    return { ok: false, error: "The code wasn\u2019t sent. Try again." };
  }
}

/** Whether that is the code the seller sent. */
export async function checkBuyerCodeAction(check: string, code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireOperator("manage_grants");
  try {
    if (/^\d{6}$/.test(code) && (await ethSeller()?.checkCode(check, code))) return { ok: true };
    return { ok: false, error: "That isn\u2019t the code. Check it, or send a new one." };
  } catch {
    return { ok: false, error: "The code couldn\u2019t be checked. Try again." };
  }
}

/** Buys ETH for the instance's own wallet, once the buyer has pressed the button to pay. */
export const buyEthAction = change("buyEth", { doing: (usd) => `Buying ${dollars(usd)} of ETH`, done: (usd) => `${dollars(usd)} of ETH bought. It\u2019s on its way.` }, async (usd: number, checks: BuyerChecks): Promise<{ ok: true } | { ok: false; error: string }> => {
  await requireOperator("manage_grants");
  try {
    await buyEth(usd, checks);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

/** Opens Stripe's page to pay on, for an amount to add to the funding. Nothing is charged by asking. */
export const startCardPaymentAction = change("startCardPayment", { doing: (amountUsd) => `Opening the page to pay ${dollars(amountUsd)}`, done: "Press Add money again to go to the payment page.", record: (amountUsd) => `Went to pay ${dollars(amountUsd)} by card.` }, async (amountUsd: number, requestRef: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> => {
  await requireOperator("manage_grants");
  return startCardPayment(amountUsd, requestRef);
});

/** What became of a card payment, asked every few seconds by whoever has just come back from paying. */
export async function readCardPaymentAction(id: string): Promise<CardPayment | null> {
  await requireOperator("manage_grants");
  const payment = await readCardPayment(id);
  if (payment?.state === "added") fundingChanged();
  return payment;
}

/** Stops jobs and takes back all the ETH that is set aside. It comes to the instance's own wallet, and nowhere else can be named. */
export const takeEthBackAction = change("takeEthBack", { doing: "Stopping jobs and taking your ETH back", done: "Jobs are stopped, and your ETH is on its way back.", record: () => "Jobs stopped, and all the ETH asked for back." }, async (): Promise<{ ok: true } | { ok: false; error: string }> => {
  await requireOperator("manage_grants");
  try {
    await takeEthBack();
    fundingChanged();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

export const startPaymentsAction = change("startPayments", { doing: "Starting payments again", done: "Payments are starting again.", record: () => "Payments started again." }, async (): Promise<{ ok: true } | { ok: false; error: string }> => {
  await requireOperator("manage_grants");
  try {
    await startPayments();
    fundingChanged();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

/** Whether what was asked of the wallet has reached the network yet, asked every few seconds until it has. */
export async function readTakingBackAction(): Promise<ClearinghouseTakingBack | null> {
  await requireOperator("manage_grants");
  const now = await readTakingBack();
  if (now?.step !== "asked" && now?.step !== "starting") fundingChanged();
  return now;
}

/** What the clearinghouse's wallet has set aside, read when someone opens Manage. The address is the instance's own, never the browser's. */
export async function readClearinghouseFundsAction(): Promise<ClearinghouseFunds> {
  await requireOperator("manage_grants");
  const { address } = await ownClearinghouse();
  if (!address) throw new Error("This instance has no clearinghouse of its own.");
  return readClearinghouseFunds(address, arbitrum());
}

/**
 * Chooses the grant new accounts start from and what each one gets. From then on a person who signs in for the
 * first time is given that allowance and an engine key of their own, with nobody making either by hand.
 */
export const setNewAccountsAction = change("setNewAccounts", { doing: "Saving the starting budget", done: "Saved. Each person who joins starts with this.", record: (input) => `New people start with ${dollars(input.allowanceUsd)}.` }, async (input: { grantId: string; allowanceUsd: number }): Promise<NewAccounts> => {
  const { provider } = await operatorApi("manage_grants");
  if (!Number.isFinite(input.allowanceUsd) || input.allowanceUsd <= 0) throw new Error("The allowance has to be more than nothing.");
  let grants;
  try {
    grants = await provider.budgets.listGrants();
  } catch (error) {
    throw new Error(explain(error));
  }
  if (!grants.some((grant) => grant.id === input.grantId)) throw new Error("That fund isn't on the engine any more. Nothing was changed.");
  const start: NewAccounts = { grantId: input.grantId, allowance: usd(input.allowanceUsd) };
  await settingsStore().saveNewAccounts(start);
  newAccountsChosen();
  revalidatePath("/console/funding");
  return start;
});

/** Switching a capability on or off is a member's to do; its markup is pricing, an owner's. */
export const updateCapabilityAction = change("updateCapability", { doing: "Saving it", done: "Saved.", record: (_app, patch) => capabilityChange(patch) }, async (app: string, patch: Partial<Omit<CapabilitySetting, "app">>): Promise<CapabilitySetting> => {
  const onlySwitches = Object.keys(patch).every((key) => key === "enabled");
  return (await (await operatorApi(onlySwitches ? "switch_capability" : "set_pricing")).updateCapabilitySetting(app, patch)).data;
});

export const setOperatorBlockedAction = change("setOperatorBlocked", { doing: "Updating the GPU operator", done: (_url, blocked) => (blocked ? "GPU operator blocked." : "GPU operator allowed.") }, async (orchestratorUrl: string, blocked: boolean): Promise<boolean> => {
  return (await (await operatorApi("block_compute")).setComputeOperatorBlocked(orchestratorUrl, blocked)).data;
});

export const saveInstanceSettingsAction = change("saveInstanceSettings", { doing: "Saving settings", done: "Settings saved. They apply everywhere within 10 seconds." }, async (settings: InstanceSettings): Promise<{ ok: true } | { ok: false; error: string }> => {
  await operatorApi("change_settings");
  const before = (await currentSettings()).settings;
  const result = await saveSettings(settings);
  if (result.ok) {
    noteDetail(settingsChange(before, (await currentSettings()).settings));
    revalidatePath("/", "layout");
  }
  return result;
});

/** Forgets what the Settings page saved, and answers with the settings the instance was deployed with. */
export const resetInstanceSettingsAction = change("resetInstanceSettings", { doing: "Resetting settings", done: "Settings reset to the deployed config.", again: () => ({ title: "Reset settings to the deployed config?", body: "Everything saved on the Settings page is forgotten, and the instance goes back to the config it was deployed with within 10 seconds. That can switch a surface on or off.", confirm: "Reset" }) }, async (): Promise<InstanceSettings> => {
  await operatorApi("change_settings");
  await resetSettings("settings");
  revalidatePath("/", "layout");
  return (await currentSettings()).settings;
});

/** Puts every capability back as the instance was deployed with it, and answers with the page's rows as they then are. */
export const resetCapabilitiesAction = change("resetCapabilities", { doing: "Resetting models", done: "Models reset to the deployed config.", again: () => ({ title: "Reset models to the deployed config?", body: "Each one goes back to how the instance was deployed with it, within 10 seconds. That changes what people can use and what they are charged.", confirm: "Reset" }) }, async (): Promise<CapabilityRow[]> => {
  await (await operatorApi("set_pricing")).resetCapabilitySettings();
  revalidatePath("/", "layout");
  // A new client: it reads the config as it is now, where the one that reset still holds what it started with.
  return (await capabilityRows(await operatorApi("set_pricing"))).rows;
});

export const issueKeyAction = change("issueKey", { doing: "Issuing the key", done: "Key issued.", shown: (result) => ("token" in result && result.token ? { title: "Copy the key now", description: "It's shown once. Store it somewhere safe.", value: result.token, kind: "secret" } : null) }, async (input: { actor_id: string; label: string; kind: IssuableKeyKind }): Promise<{ key: AccessKey; token: string | null } | { error: string }> => {
  try {
    return (await (await operatorApi("manage_keys")).issueAccessKey(input)).data;
  } catch (error) {
    return { error: explain(error) };
  }
});

export const revokeKeyAction = change("revokeKey", { doing: "Revoking the key", done: "Key revoked." }, async (keyId: string): Promise<AccessKey | null> => {
  return (await (await operatorApi("manage_keys")).revokeAccessKey(keyId)).data;
});

/** Revokes an API key someone made on the Developers page. Null when there is no such key. */
export const revokePersonApiKeyAction = change("revokePersonApiKey", { doing: "Revoking the key", done: "Key revoked." }, async (id: string): Promise<PersonApiKey | null> => {
  const revoked = (await (await operatorApi("manage_keys")).revokePersonApiKey(id)).data;
  revalidatePath("/console/customers", "layout");
  return revoked;
});

/** What everyone's own keys are held to (`docs/api-keys.md`, section 16). Every key a person has or makes is held to it from the next time it is used. */
export const setKeyRulesAction = change("setKeyRules", { doing: "Saving the rules", done: "Rules saved.", record: keyRulesSaid }, async ({ month, inDollars, maxDays, models }: TypedKeyRules): Promise<{ rules: KeyRules } | { refused: string }> => {
  const client = await operatorApi("manage_keys");
  const money = moneyShown(await instance());
  // The amount was typed in what the page showed. Read as the other, it would be another limit.
  if (inDollars !== money.ownerPays) return { refused: "This page is out of date. Reload it, then try again." };
  const limitCredits = month === null ? (await (await api()).getKeyRules()).data.limitCredits : limitFrom(month, money);
  if (limitCredits === undefined) return { refused: "That spending limit isn’t an amount." };
  try {
    const rules = (await client.setKeyRules({ limitCredits, maxDays, models })).data;
    revalidatePath("/console", "layout");
    return { rules };
  } catch (error) {
    if (error instanceof ApiKeyRefused) return { refused: error.message };
    throw error;
  }
});

/**
 * Makes a key that belongs to the instance, with a budget of its own out of the funding (`docs/api-keys.md`).
 * The full key is in the answer and nowhere else afterwards.
 */
export const createSharedApiKeyAction = change("createSharedApiKey", { doing: "Making the key", done: "Key made.", record: (_label, budgetUsd) => `Key made with a budget of ${dollars(budgetUsd)}.`, shown: (result) => ("secret" in result ? { title: "Copy the key now", description: "It's shown once. Store it somewhere safe.", value: result.secret, kind: "secret" } : null) }, async (label: string, budgetUsd: number, terms: KeyTerms): Promise<{ row: SharedKeyRow; secret: string } | { refused: string }> => {
  const { session } = await requireOperator("manage_keys");
  if (typeof label !== "string" || !Number.isFinite(budgetUsd)) return { refused: "Give the key a name and a budget." };
  const client = await operatorApi("manage_keys");
  try {
    const { secret, ...key } = (await client.createSharedApiKey({ label, budget: usd(budgetUsd), madeBy: session.userId, expiresAt: terms.expiresAt, models: terms.models })).data;
    revalidatePath("/console", "layout");
    const [row] = await sharedKeyRows(client, [key]);
    return { row: row as SharedKeyRow, secret };
  } catch (error) {
    if (error instanceof ApiKeyRefused) return { refused: error.message };
    throw error;
  }
});

/** How a shared key stands now, for a page waiting to see it used (`listSharedApiKeys`). */
export async function readSharedApiKeyAction(id: string): Promise<SharedKeyRow | null> {
  const client = await operatorApi();
  const key = (await client.listSharedApiKeys()).data?.find((entry) => entry.id === id);
  return key ? ((await sharedKeyRows(client, [key]))[0] ?? null) : null;
}

/** Changes when a shared key ends and which models it may use. */
export const changeSharedApiKeyAction = change("changeSharedApiKey", { doing: "Changing the key", done: "Key changed." }, async (id: string, terms: Partial<KeyTerms>): Promise<{ row: SharedKeyRow } | { refused: string }> => {
  const client = await operatorApi("manage_keys");
  try {
    const key = (await client.changeSharedApiKey(id, { expiresAt: terms.expiresAt, models: terms.models })).data;
    if (!key) return { refused: "That key isn't here any more." };
    revalidatePath("/console", "layout");
    const [row] = await sharedKeyRows(client, [key]);
    return { row: row as SharedKeyRow };
  } catch (error) {
    if (error instanceof ApiKeyRefused) return { refused: error.message };
    throw error;
  }
});

/** Puts a new key in the place of a shared one, on the same budget. The full key is in the answer and nowhere else afterwards. */
export const replaceSharedApiKeyAction = change("replaceSharedApiKey", { doing: "Replacing the key", done: "Key replaced.", record: (_id, keepOld) => (keepOld ? "Key replaced. The old one works for another day." : "Key replaced. The old one stopped."), shown: (result) => ("secret" in result ? { title: "Copy the new key now", description: "It's shown once. Store it somewhere safe.", value: result.secret, kind: "secret" } : null) }, async (id: string, keepOld: boolean): Promise<{ row: SharedKeyRow; secret: string } | { refused: string }> => {
  const client = await operatorApi("manage_keys");
  try {
    const replaced = (await client.replaceSharedApiKey(id, keepOld === true)).data;
    if (!replaced) return { refused: "That key isn't here any more." };
    const { secret, ...key } = replaced;
    revalidatePath("/console", "layout");
    const [row] = await sharedKeyRows(client, [key]);
    return { row: row as SharedKeyRow, secret };
  } catch (error) {
    if (error instanceof ApiKeyRefused) return { refused: error.message };
    throw error;
  }
});

/** Revokes a shared key and gives what is left of its budget back to the funding. */
export const revokeSharedApiKeyAction = change("revokeSharedApiKey", { doing: "Revoking the key", done: "Key revoked." }, async (id: string): Promise<{ row: SharedKeyRow } | { refused: string }> => {
  const client = await operatorApi("manage_keys");
  const key = (await client.revokeSharedApiKey(id)).data;
  if (!key) return { refused: "That key isn't here any more." };
  revalidatePath("/console", "layout");
  const [row] = await sharedKeyRows(client, [key]);
  return { row: row as SharedKeyRow };
});

export const addToSharedApiKeyAction = change("addToSharedApiKey", { doing: (_id, amountUsd) => `Adding ${dollars(amountUsd)} of budget`, done: (_id, amountUsd) => `${dollars(amountUsd)} of budget added.` }, async (id: string, amountUsd: number, operationRef: string): Promise<{ row: SharedKeyRow } | { refused: string }> => {
  const client = await operatorApi("manage_keys");
  const key = (await client.listSharedApiKeys()).data?.find((entry) => entry.id === id && entry.status !== "revoked");
  if (!key) return { refused: "That key isn't here any more." };
  const result = await addMoney(amountUsd, operationRef, (amount) => client.provider.budgets.topUpAllocation(key.account_id, amount, operationRef));
  revalidatePath("/console", "layout");
  if (!result.ok) return { refused: result.error };
  const [row] = await sharedKeyRows(client, [key]);
  return { row: row as SharedKeyRow };
});

/** Gives a shared key's app an address to be told at when a generation ends. The secret is in the answer and nowhere else afterwards. */
export const setKeyNoticesAction = change("setKeyNotices", { doing: "Saving the address", done: "Address saved.", shown: (result) => ("secret" in result ? { title: "Copy the signing secret now", description: "It's shown once. Your server uses it to check that a notice came from here.", value: result.secret, kind: "secret" } : null) }, async (id: string, url: string): Promise<{ notices: KeyNoticesState; secret: string } | { refused: string }> => {
  const client = await operatorApi("manage_keys");
  if (typeof id !== "string" || typeof url !== "string") return { refused: "Give a full address that starts with https://." };
  try {
    const set = (await client.setKeyNotices(id, url)).data;
    if (!set) return { refused: "That key isn't here any more." };
    revalidatePath("/console", "layout");
    return { notices: set.state, secret: set.secret };
  } catch (error) {
    if (error instanceof ApiKeyRefused) return { refused: error.message };
    throw error;
  }
});

export const removeKeyNoticesAction = change("removeKeyNotices", { doing: "Stopping notices", done: "Notices stopped." }, async (id: string): Promise<boolean> => {
  const removed = (await (await operatorApi("manage_keys")).removeKeyNotices(id)).data;
  revalidatePath("/console", "layout");
  return removed;
});

/** Sends a shared key's address a test, and says whether it arrived. */
export const testKeyNoticesAction = change("testKeyNotices", { doing: "Sending a test", done: "Test sent." }, async (id: string): Promise<NoticeResult> => {
  const result = (await (await operatorApi("manage_keys")).testKeyNotices(id)).data;
  revalidatePath("/console", "layout");
  return result;
});

/** What a change to the links for new people answers with: the links as they now are, or why nothing changed. */
export type InvitationsResult = { ok: true; invitations: PersonInvitationRow[]; made?: NewPersonInvitation } | { ok: false; error: string };

/**
 * Makes a link that admits new people as ordinary users (`docs/developer-only-instance.md`, S10). The link
 * is in the answer and nowhere else afterwards.
 */
export const createPersonInvitationAction = change("createPersonInvitation", { doing: "Making the invitation", done: "Invitation made.", shown: (result) => (result.ok && result.made ? { title: "Copy the link now", description: "It's shown once. Anyone who has it can make an account while it has room.", value: result.made.path, kind: "path" } : null) }, async (input: { label: string; maxUses: number; expiresAt: string | null }): Promise<InvitationsResult> => {
  const { session } = await requireOperator("invite_people");
  const client = await operatorApi("invite_people");
  try {
    const made = (await client.createPersonInvitation({ label: String(input.label ?? ""), maxUses: Number(input.maxUses), expiresAt: typeof input.expiresAt === "string" ? input.expiresAt : undefined, by: session.userId })).data;
    await operatorAudit().write("change", actorOf(session), { operation: "operator_create_person_invitation", target: made.id, detail: `${made.max_uses}` });
    revalidatePath("/console/customers");
    return { ok: true, invitations: await personInvitationRows(client), made };
  } catch (error) {
    if (error instanceof PersonInvitationRefused) return { ok: false, error: error.message };
    throw error;
  }
});

/** Withdraws a link for new people. People who already came through it keep their accounts. */
export const revokePersonInvitationAction = change("revokePersonInvitation", { doing: "Withdrawing the invitation", done: "Invitation withdrawn." }, async (id: string): Promise<InvitationsResult> => {
  const { session } = await requireOperator("invite_people");
  const client = await operatorApi("invite_people");
  if ((await client.revokePersonInvitation(String(id))).data) await operatorAudit().write("change", actorOf(session), { operation: "operator_revoke_person_invitation", target: String(id), detail: "revoked" });
  revalidatePath("/console/customers");
  return { ok: true, invitations: await personInvitationRows(client) };
});

/** The operator's decision on a report; answers with every report, as the queue shows them. */
export const resolveReportAction = change("resolveReport", { doing: "Settling the report", done: (_id, outcome) => (outcome === "hidden" ? "Character hidden." : "Report dismissed.") }, async (id: string, outcome: "dismissed" | "hidden"): Promise<ReportQueue> => {
  // Nothing puts a character back once it is taken down.
  await requireOperator("resolve_report", { lasting: outcome !== "dismissed" });
  await moderation().resolve(id, outcome);
  return reportsForConsole();
});

/** The operator's decision on a report of something made here. Removing deletes it from the library it is in, so it is written to the audit log. */
export const resolveResultReportAction = change("resolveResultReport", { doing: "Settling the report", done: (_id, outcome) => (outcome === "removed" ? "Result deleted." : "Report dismissed.") }, async (id: string, outcome: "dismissed" | "removed"): Promise<ReportQueue> => {
  const { session } = await requireOperator("resolve_report", { lasting: outcome !== "dismissed" });
  if (outcome !== "dismissed" && outcome !== "removed") throw new Error("A report is dismissed, or its result removed.");
  if (await resultReports().resolve(String(id), outcome)) await operatorAudit().write("change", actorOf(session), { operation: "operator_resolve_result_report", target: String(id), detail: outcome });
  return reportsForConsole();
});

/** The signed-in operator, as the audit log names whoever did something from the web console. */
const actorOf = (session: Session) => ({ userId: session.userId, name: session.name, deviceId: null, deviceName: null });

/** Revokes one operator phone: anyone their own, an owner anyone's. Answers with the phones still enrolled. */
export const revokeOperatorPhoneAction = change("revokeOperatorPhone", { doing: "Revoking the phone", done: "Phone revoked." }, async (id: string): Promise<OperatorPhone[]> => {
  const { session } = await requireOperator();
  const phone = (await operatorDevices().list()).find((entry) => entry.id === id);
  if (phone && phone.user_id !== session.userId) await requireOperator("manage_team");
  await operatorDevices().revoke(id, actorOf(session));
  revalidatePath("/console", "layout");
  return operatorDevices().list();
});

/** Revokes every operator phone; answers with the phones still enrolled. */
export const revokeAllOperatorPhonesAction = change("revokeAllOperatorPhones", { doing: "Revoking every phone", done: "Every console phone revoked.", again: () => ({ title: "Revoke every console phone?", body: "The console stops on every phone at its next request, and none is sent another alert. Each person signs in again on their phone to get it back.", confirm: "Revoke all" }) }, async (): Promise<OperatorPhone[]> => {
  const { session } = await requireOperator("manage_team");
  await operatorDevices().revokeAll(actorOf(session));
  revalidatePath("/console", "layout");
  return operatorDevices().list();
});

/**
 * Closes the notice that these phones were added, for the operator who asked and nobody else. The phones stay
 * marked on System until they are two days old.
 */
/** The operator has System open, where new phones are listed and tagged: its dot has done its job. Their own, so any role. */
export async function seeNewPhonesAction(): Promise<void> {
  const { session } = await requireOperator();
  await operatorDevices().seeNewPhones(session.userId);
  revalidatePath("/console", "layout");
}

/** Closes the notice for the operator who asked. Their own, so any role. */
export async function dismissNewPhonesAction(phoneIds: string[]): Promise<void> {
  const { session } = await requireOperator();
  const ids = Array.isArray(phoneIds) ? phoneIds.filter((id): id is string => typeof id === "string").slice(0, 100) : [];
  await operatorDevices().dismissNewPhones(session.userId, ids);
  revalidatePath("/console", "layout");
}

/** Chooses what the operator who asked is emailed. Their own, so any role. */
export async function chooseEmailAlertsAction(kinds: string[]): Promise<EmailAlertsChanged> {
  const { session } = await requireOperator();
  await alertEmails().choose(session.userId, kindsOf(kinds));
  revalidatePath("/console/alerts/settings");
  return { ok: true, email: await ownEmail(session.userId) };
}

/** Emails the operator who asked a test, to the address they sign in with and no other. */
export async function testEmailAlertAction(): Promise<EmailAlertsChanged> {
  const { session } = await requireOperator();
  const result = await alertEmails().test(session.userId);
  revalidatePath("/console/alerts/settings");
  const email = await ownEmail(session.userId);
  return result.sent ? { ok: true, email } : { ok: false, error: `The test wasn't sent: ${result.problem}.`, email };
}

const DESTINATION_GONE = "Alerts don't go there any more. Reload the page.";
const SERVICES: readonly WebhookService[] = ["slack", "discord", "teams", "other"];

/** Chooses what one of the team's destinations is told of. The instance's and not one person's, so an owner's. */
export const chooseDestinationAlertsAction = change("chooseDestinationAlerts", { doing: "Saving it", done: "Saved.", record: (_id, kinds) => `It is told of ${kindsOf(kinds).length} kinds of alert.` }, async (id: string, kinds: string[]): Promise<DestinationsChanged> => {
  await requireOperator("change_settings");
  const kept = await alertWebhooks().choose(String(id), kindsOf(kinds));
  revalidatePath("/console/alerts/settings");
  const destinations = await teamDestinations();
  return kept ? { ok: true, destinations } : { ok: false, error: DESTINATION_GONE, destinations };
});

/**
 * Adds a place the whole team's alerts go. Its address can be all it takes to post there, so it is never said again:
 * what is asked for is one value, which the record doesn't take for what the change was made to.
 */
export const addDestinationAction = change("addDestination", {
  doing: "Adding it",
  done: "Added.",
  record: ({ service }) => `Alerts also go to ${SERVICE_NAMES[SERVICES.find((entry) => entry === service) ?? "other"]}.`,
  shown: (result: DestinationAdded) => (result.ok && result.secret ? { title: "Copy the signing secret now", description: "It's shown once. Your server checks each call with it.", value: result.secret, kind: "secret" as const } : null),
}, async (input: { service: WebhookService; name: string; address: string }): Promise<DestinationAdded> => {
  await requireOperator("change_settings");
  const service = SERVICES.find((entry) => entry === input.service);
  if (!service) return { ok: false, error: "Choose where alerts go." };
  try {
    const { id, secret } = await addDestination({ service, name: String(input.name), address: String(input.address) });
    revalidatePath("/console/alerts/settings");
    return { ok: true, destinations: await teamDestinations(), id, secret };
  } catch (error) {
    if (error instanceof DestinationRefused) return { ok: false, error: error.message };
    throw error;
  }
});

/** Stops sending the team's alerts to one place, and forgets its address. */
export const removeDestinationAction = change("removeDestination", { doing: "Removing it", done: "Removed." }, async (id: string): Promise<DestinationsChanged> => {
  await requireOperator("change_settings");
  const removed = await removeDestination(String(id));
  revalidatePath("/console/alerts/settings");
  const destinations = await teamDestinations();
  return removed === null ? { ok: false, error: DESTINATION_GONE, destinations } : { ok: true, destinations };
});

/** Sends one of the team's destinations a test. */
export const testDestinationAction = change("testDestination", { doing: "Sending a test", done: "Test sent." }, async (id: string): Promise<DestinationsChanged> => {
  await requireOperator("change_settings");
  const result = await alertWebhooks().test(String(id));
  revalidatePath("/console/alerts/settings");
  const destinations = await teamDestinations();
  return result.sent ? { ok: true, destinations } : { ok: false, error: `The test didn't arrive: ${result.problem}.`, destinations };
});

/** What a change to the team answers with: the team as it now is, or why nothing changed. */
export type TeamResult = { ok: true; team: OperatorTeam } | { ok: false; error: string };

const teamNow = async (role: OperatorRole): Promise<TeamResult> => ({ ok: true, team: await teamManagement().view(role) });

type TrustedAppsResult = { ok: true; apps: TrustedApp[] } | { ok: false; error: string };

/** Trusts an app that signs people in here. Answers with every trusted app. */
export const trustAppAction = change("trustApp", { doing: "Adding the app", done: "App added." }, async (input: { name: string; redirectUri: string }): Promise<TrustedAppsResult> => {
  const { session } = await requireOperator("manage_keys");
  try {
    await trustedApps().add(actorOf(session), { name: String(input.name), redirectUri: String(input.redirectUri) }, await origin());
  } catch (error) {
    if (error instanceof TrustedAppRefused) return { ok: false, error: error.message };
    throw error;
  }
  return { ok: true, apps: await trustedApps().list() };
});

/** Stops trusting an app, which signs everyone out of it. Answers with the ones still trusted. */
export const stopTrustingAppAction = change("stopTrustingApp", { doing: "Removing the app", done: "App removed." }, async (id: string): Promise<TrustedAppsResult> => {
  const { session } = await requireOperator("manage_keys");
  await trustedApps().remove(actorOf(session), String(id));
  return { ok: true, apps: await trustedApps().list() };
});

/** Makes an invitation to the team. Its link is in the answer and nowhere else afterwards. */
export const inviteOperatorAction = change("inviteOperator", { doing: "Making the invitation", done: "Invitation made.", shown: (result) => (result.ok ? { title: "Copy the link now", description: "It's shown once. Whoever opens it and signs in joins the team.", value: result.invitation.path, kind: "path" } : null) }, async (role: OperatorRole): Promise<{ ok: true; invitation: NewOperatorInvitation; team: OperatorTeam } | { ok: false; error: string }> => {
  const standing = await requireOperator("manage_team");
  if (!OPERATOR_ROLES.includes(role)) return { ok: false, error: "Choose a role for the invitation." };
  const invitation = await teamManagement().invite(actorOf(standing.session), role);
  revalidatePath("/console/team");
  return { ok: true, invitation, team: await teamManagement().view(standing.role) };
});

export const revokeInvitationAction = change("revokeInvitation", { doing: "Withdrawing the invitation", done: "Invitation withdrawn." }, async (id: string): Promise<TeamResult> => {
  const standing = await requireOperator("manage_team");
  await teamManagement().revokeInvitation(actorOf(standing.session), id);
  revalidatePath("/console/team");
  return teamNow(standing.role);
});

/** Gives someone on the team a role in the console, changes it, or with "none" takes the console away and leaves the rest. */
export const setOperatorRoleAction = change("setOperatorRole", { doing: "Changing the role", done: "Role changed." }, async (userId: string, role: OperatorRole | "none"): Promise<TeamResult> => {
  const standing = await requireOperator("manage_team");
  if (role !== "none" && !OPERATOR_ROLES.includes(role)) return { ok: false, error: "Choose a role." };
  const team = teamManagement();
  const actor = actorOf(standing.session);
  if (role !== "none" && (await team.roleOf(userId)) === null) {
    const person = (await userRows(await operatorApi("manage_team"), { only: userId })).people.find(({ id }) => id === userId);
    if (!person) return { ok: false, error: TEAM_REFUSALS.missing };
    await team.add(actor, { userId, name: person.name, email: person.email }, role);
  } else {
    const change = role === "none" ? await team.takeRole(actor, userId) : await team.setRole(actor, userId, role);
    if (change !== "done") return { ok: false, error: TEAM_REFUSALS[change] };
  }
  revalidatePath("/console", "layout");
  // Their own role may be the one that changed.
  return teamNow((await requireOperator()).role);
});

/** Makes a link that lets one person work in the company's workspace, with no role in the console. */
export const inviteToCompanyAction = change("inviteToCompany", { doing: "Making the invitation", done: "Invitation made.", shown: (result) => (result.ok ? { title: "Copy the link now", description: "Whoever opens it and signs in joins the team.", value: result.invitation.path, kind: "path" } : null) }, async (): Promise<{ ok: true; invitation: { id: string; path: string; expires_at: string } } | { ok: false; error: string }> => {
  const { session } = await requireOperator("invite_people");
  const company = await companyWorkspace();
  if (!company) return { ok: false, error: "This instance has no workspace of its own." };
  await seatTeam(await operators().operators());
  const { id, token, expires_at } = await workspaceStore().invite(company.id, { email: null, role: "member", invitedBy: session.userId });
  revalidatePath("/console/team");
  return { ok: true, invitation: { id, path: `/join/${token}`, expires_at } };
});

/** Another workspace for the company, with a budget of its own. Whoever makes it is in it, with the other owners. */
export const createCompanyWorkspaceAction = change("createCompanyWorkspace", { doing: "Making the workspace", done: "Workspace made." }, async (name: string, amountUsd: number, operationRef: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> => {
  const { session } = await requireOperator("manage_team");
  const client = await operatorApi("manage_team");
  if (!(await companyWorkspace())) return { ok: false, error: "This instance has no workspace of its own." };
  const made = await client.createCompanyWorkspace(name, session.userId).catch((cause: unknown) => (cause instanceof Error ? cause.message : "That workspace wasn't made."));
  if (typeof made === "string") return { ok: false, error: made };
  await seatTeam(await operators().operators());
  // It is there whether or not its budget was set aside. Its page shows what it has, and adds more.
  await addMoney(amountUsd, operationRef, (amount) => client.provider.budgets.topUpAllocation(made.data.id, amount, operationRef));
  revalidatePath("/console", "layout");
  return { ok: true, id: made.data.id };
});

/** The workspace of the company's that people are added to and taken out of: any but the first, which is everyone's. */
async function otherCompanyWorkspace(id: string): Promise<boolean> {
  return (await companyWorkspaces()).slice(1).some((workspace) => workspace.id === id);
}

export const addToWorkspaceAction = change("addToWorkspace", { doing: "Adding them", done: "Added." }, async (workspaceId: string, userId: string): Promise<{ ok: true } | { ok: false; error: string }> => {
  const client = await operatorApi("manage_team");
  const company = await companyWorkspace();
  const person = company && (await client.getWorkspace(company.id)).data?.members.find((member) => member.user_id === userId);
  if (!person || !(await otherCompanyWorkspace(workspaceId))) return { ok: false, error: "Only someone on the Team can be added." };
  await client.addToWorkspace(workspaceId, { id: userId, name: person.name, email: person.email }, partOf(await operators().role(userId)));
  revalidatePath("/console", "layout");
  return { ok: true };
});

/** Sets the most someone may spend in one of the company's workspaces in a month, in dollars. Null takes it away. */
export const setMemberLimitAction = change("setMemberLimit", { doing: "Setting the limit", done: "Limit saved." }, async (workspaceId: string, userId: string, amountUsd: number | null): Promise<{ ok: true } | { ok: false; error: string }> => {
  const client = await operatorApi("manage_team");
  const refused = await client.setMemberLimit(workspaceId, userId, amountUsd).then(() => null, (cause: unknown) => (cause instanceof Error ? cause.message : "That limit wasn’t saved."));
  if (refused !== null) return { ok: false, error: refused };
  revalidatePath("/console", "layout");
  return { ok: true };
});

/** Takes someone out of one of the company's workspaces. They stay on the team. */
export const removeFromWorkspaceAction = change("removeFromWorkspace", { doing: "Taking them out", done: "Taken out of the workspace." }, async (workspaceId: string, userId: string): Promise<{ ok: true } | { ok: false; error: string }> => {
  await operatorApi("manage_team");
  if (!(await otherCompanyWorkspace(workspaceId))) return { ok: false, error: "Everyone on the Team is in this workspace." };
  if ((await operators().role(userId)) === "owner") return { ok: false, error: "Owners are in every workspace." };
  await takeOut(workspaceId, userId);
  revalidatePath("/console", "layout");
  return { ok: true };
});

/** Withdraws one. */
export const revokeCompanyInvitationAction = change("revokeCompanyInvitation", { doing: "Withdrawing the invitation", done: "Invitation withdrawn." }, async (id: string): Promise<{ ok: true } | { ok: false; error: string }> => {
  await requireOperator("invite_people");
  const company = await companyWorkspace();
  const workspaces = workspaceStore();
  if (!company || !(await workspaces.listInvitations(company.id)).some((invitation) => invitation.id === id)) return { ok: false, error: "That invitation is no longer waiting." };
  await workspaces.revokeInvitation(id);
  revalidatePath("/console/team");
  return { ok: true };
});

/**
 * Takes someone off the team: an owner anyone, and anyone themselves. Whoever leaves has no console to come
 * back to, so the answer for them is only that it is done.
 */
export const removeOperatorAction = change("removeOperator", { doing: "Updating the team", done: "Removed from the team." }, async (userId: string): Promise<TeamResult | { ok: true; left: true }> => {
  const standing = await requireOperator();
  const leaving = userId === standing.session.userId;
  if (!leaving) await requireOperator("manage_team");
  const change = await teamManagement().remove(actorOf(standing.session), userId);
  if (change !== "done") return { ok: false, error: TEAM_REFUSALS[change] };
  revalidatePath("/console", "layout");
  if (!leaving) return teamNow(standing.role);
  // With no user app and no developer console there is nothing left for them to open, so leaving also signs them out.
  if (afterLeavingTeam(await instance()) === null) await clearSession();
  return { ok: true, left: true };
});

/** What a change to the team's agents answers with. A new key is in the answer and nowhere else afterwards. */
type AgentsChanged = { ok: true; agents: TeamAgent[] } | { ok: false; error: string };
type AgentKeyed = { ok: true; agents: TeamAgent[]; name: string; key: string } | { ok: false; error: string };

const AGENT_GONE = { ok: false as const, error: "That agent isn't on the team any more. Reload the page." };
const agentKeyShown = (result: AgentKeyed) => (result.ok ? { title: "Copy the key now", description: "It's shown once. Give it only to this agent.", value: result.key, kind: "secret" as const } : null);

export const addTeamAgentAction = change("addTeamAgent", { doing: "Adding the agent", done: "Agent added.", shown: agentKeyShown }, async (name: string, days: TeamAgentKeyDays): Promise<AgentKeyed> => {
  const { session } = await requireOperator("manage_team");
  try {
    const { key, name: called } = await teamAgents().add(actorOf(session), String(name), agentKeyDays({ days }));
    return { ok: true, agents: await teamAgents().list(), name: called, key };
  } catch (error) {
    if (error instanceof TeamAgentRefused) return { ok: false, error: error.message };
    throw error;
  }
});

export const setTeamAgentPausedAction = change("setTeamAgentPaused", { doing: "Updating the agent", done: (_id, paused) => (paused ? "Agent paused." : "Agent resumed.") }, async (id: string, paused: boolean): Promise<AgentsChanged> => {
  const { session } = await requireOperator("manage_team");
  if (!await teamAgents().setPaused(actorOf(session), String(id), paused === true)) return AGENT_GONE;
  return { ok: true, agents: await teamAgents().list() };
});

export const setTeamAgentPermissionsAction = change("setTeamAgentPermissions", { doing: "Updating the agent", done: "Agent updated." }, async (id: string, permissions: AgentPermission[]): Promise<AgentsChanged> => {
  const { session } = await requireOperator("manage_team");
  if (!await teamAgents().setPermissions(actorOf(session), String(id), agentPermissions({ permissions }))) return AGENT_GONE;
  return { ok: true, agents: await teamAgents().list() };
});

export const replaceTeamAgentKeyAction = change("replaceTeamAgentKey", { doing: "Replacing the key", done: "Key replaced.", shown: agentKeyShown }, async (id: string, days: TeamAgentKeyDays): Promise<AgentKeyed> => {
  const { session } = await requireOperator("manage_team");
  const agent = await teamAgents().replaceKey(actorOf(session), String(id), agentKeyDays({ days }));
  return agent ? { ok: true, agents: await teamAgents().list(), name: agent.name, key: agent.key } : AGENT_GONE;
});

export const removeTeamAgentAction = change("removeTeamAgent", { doing: "Removing the agent", done: "Agent removed." }, async (id: string): Promise<AgentsChanged> => {
  const { session } = await requireOperator("manage_team");
  if (!await teamAgents().remove(actorOf(session), String(id))) return AGENT_GONE;
  return { ok: true, agents: await teamAgents().list() };
});

/** Carries out the change an agent on the team proposed. Whoever approves it must be allowed to make it themselves. */
export const approveProposalAction = change("approveProposal", { doing: "Making the change", done: "Approved. The change is made." }, async (id: string): Promise<{ ok: true } | { ok: false; error: string }> => {
  await requireOperator("close_finding");
  const proposal = (await agentFindings().find(String(id)))?.proposal;
  if (!proposal) return { ok: false, error: "That is no longer there. Reload the page." };
  const { session } = await requireOperator(PROPOSALS[proposal.change].needs);
  const approved = await agentFindings().approve(actorOf(session), String(id), await buildOperatorClient());
  // It can have been to an account, a model or a job.
  revalidatePath("/console", "layout");
  return approved.ok ? { ok: true } : approved;
});

/**
 * Makes a change the console's chat offered. What it is, and to what, is read from the conversation as the server keeps
 * it: the browser says only which message was pressed on, and only someone's own chats can be named.
 */
export const makeChatChangeAction = change("makeChatChange", { doing: "Making the change", done: "The change is made." }, async (at: { chat: string; message: string }): Promise<{ ok: true } | { ok: false; error: string }> => {
  const [chat, message] = [String(at.chat), String(at.message)];
  const client = await consoleChat();
  const offered = changeIn((await client.getConversation(chat)).data, message);
  if (!offered) return { ok: false, error: CHANGE_ANSWERED };
  const { session } = await requireOperator(PROPOSALS[offered.change].needs);
  // Taken before it is carried out, so two presses at once make it once.
  const taken = (await client.settleChange(chat, message, "made")).data;
  if (!taken) return { ok: false, error: CHANGE_ANSWERED };
  const made = await carryOut(await buildOperatorClient(), taken, `chat-${message}`);
  if (!made.ok) await client.settleChange(chat, message, made.gone ? "gone" : "waiting");
  await operatorAudit().write("change", actorOf(session), { operation: "chat_change", target: taken.target, detail: made.ok ? madeInPublic(taken) : `${FAILED}${proposalInPublic(taken)}` });
  revalidatePath("/console", "layout");
  return made.ok ? { ok: true } : { ok: false, error: made.error };
});

/** Closes something an agent on the team found, for everyone. Closing a proposal declines it. */
export const closeFindingAction = change("closeFinding", { doing: "Marking it done", done: "Marked as done." }, async (id: string): Promise<{ ok: true } | { ok: false; error: string }> => {
  const { session } = await requireOperator("close_finding");
  const closed = await agentFindings().close(actorOf(session), String(id));
  revalidatePath("/console/alerts");
  return closed ? { ok: true } : { ok: false, error: "That is no longer there. Reload the page." };
});

/** Carries out the change this operator has just confirmed by signing in again, once. Null when there is none. */
export async function finishPausedChangeAction(): Promise<ChangeOutcome | null> {
  await requireOperator();
  const outcome = await finishPausedChange();
  revalidatePath("/console", "layout");
  return outcome;
}

/** Forgets the change this browser paused: its operator decided against it, or has read why it wasn't made. Their own, so any role. */
export async function dropPausedChangeAction(): Promise<void> {
  const { session } = await requireOperator();
  await pausedChanges().drop(session.id);
  revalidatePath("/console", "layout");
}

/** What this browser's operator confirms the change on screen with. Null when they have no passkey here any more. Their own, so any role. */
export async function askToConfirmAction(asked: number): Promise<PublicKeyCredentialRequestOptionsJSON | null> {
  const { session } = await requireOperator();
  return Number.isSafeInteger(asked) ? passkeys().beginConfirm(session, await passkeyAddress(), asked) : null;
}

/** Whether a device's answer confirms the change it was asked about, which `finishPausedChangeAction` then carries out. */
export async function confirmChangeAction(answer: AuthenticationResponseJSON): Promise<boolean> {
  const { session } = await requireOperator();
  return passkeys().confirm(session, await passkeyAddress(), answer);
}

/** What this browser sets up a passkey with. Null when the operator's sign-in at the provider is older than five minutes. */
export async function askToSetUpPasskeyAction(): Promise<PublicKeyCredentialCreationOptionsJSON | null> {
  const { session } = await requireOperator();
  return passkeys().beginSetup(session, await passkeyAddress(), (await instance()).name);
}

/** Keeps the passkey this browser made. */
export async function setUpPasskeyAction(answer: RegistrationResponseJSON): Promise<Passkey | null> {
  const { session } = await requireOperator();
  const made = await passkeys().finishSetup(session, await passkeyAddress(), answer, browserLabel((await headers()).get("user-agent")));
  if (made) await operatorAudit().write("change", actorOf(session), { operation: "setUpPasskey", target: null, detail: `Added in ${made.name}.` });
  return made;
}

/** What this browser's operator tries a passkey out with. */
export async function askToTryPasskeyAction(): Promise<PublicKeyCredentialRequestOptionsJSON | null> {
  const { session } = await requireOperator();
  return passkeys().beginTry(session, await passkeyAddress());
}

/** The passkey that answered, when it works. Nothing is confirmed by it. */
export async function tryPasskeyAction(answer: AuthenticationResponseJSON): Promise<Passkey | null> {
  const { session } = await requireOperator();
  return passkeys().finishTry(session, await passkeyAddress(), answer);
}

/** Removes one of the operator's own passkeys; answers with those left. */
export const removePasskeyAction = change("removePasskey", { doing: "Removing it", done: "Removed." }, async (id: string): Promise<Passkey[]> => {
  const { session } = await requireOperator();
  await passkeys().remove(session.userId, String(id));
  revalidatePath("/console/account/security");
  return passkeys().list(session.userId, (await passkeyAddress()).rpId);
});

/** Makes a change to a customer, and says in words why one didn't go through. */
async function customerChange(work: () => Promise<Customer>): Promise<CustomerChanged> {
  try {
    const customer = await work();
    revalidatePath("/console/customers");
    return { ok: true, customer };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
}

export const createCustomerAction = change("createCustomer", { doing: "Adding the customer", done: "Customer added." }, async (input: { external_id: string; name: string | null; email: string | null }): Promise<CustomerChanged> => {
  const { provider } = await operatorApi("adjust_account");
  return customerChange(() => provider.customers.upsert({ external_id: input.external_id, name: input.name, email: input.email }));
});

export const setCustomerStatusAction = change("setCustomerStatus", { doing: "Updating the customer", done: (_id, status) => (status === "active" ? "Customer made active." : "Customer made inactive.") }, async (id: string, status: Customer["status"]): Promise<CustomerChanged> => {
  const { provider } = await operatorApi("adjust_account");
  return customerChange(() => provider.customers.setStatus(id, status === "active" ? "active" : "inactive"));
});

export const setCustomerLimitAction = change("setCustomerLimit", { doing: "Saving the amount", done: "Saved.", record: (_id, limitUsd) => (limitUsd === null ? "Spending limit taken away." : `Spending limit set to ${dollars(limitUsd)}.`) }, async (id: string, limitUsd: number | null): Promise<CustomerChanged> => {
  const { provider } = await operatorApi("adjust_account");
  if (limitUsd !== null && (!Number.isFinite(limitUsd) || limitUsd <= 0)) return { ok: false, error: "The amount has to be more than zero." };
  return customerChange(() => provider.customers.setLimit(id, limitUsd === null ? null : usd(limitUsd)));
});

type CustomerKeyMade = { ok: true; key: CustomerKey; secret: string } | { ok: false; error: string };

export const createCustomerKeyAction = change("createCustomerKey", { doing: "Making the key", done: "Key made.", shown: (result: CustomerKeyMade) => (result.ok ? { title: "Copy the key now", description: "It's shown once. Give it to the customer somewhere safe.", value: result.secret, kind: "secret" } : null) }, async (id: string, label: string): Promise<CustomerKeyMade> => {
  const { provider } = await operatorApi("adjust_account");
  try {
    return { ok: true, ...(await provider.customers.createKey(id, label)) };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});

export const revokeCustomerKeyAction = change("revokeCustomerKey", { doing: "Revoking the key", done: "Key revoked." }, async (id: string, keyId: string): Promise<{ ok: true; key: CustomerKey } | { ok: false; error: string }> => {
  const { provider } = await operatorApi("adjust_account");
  try {
    return { ok: true, key: await provider.customers.revokeKey(id, keyId) };
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
});
