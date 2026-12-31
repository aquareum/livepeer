import "server-only";

import { EngineError, OutcomeUnknown, SERVER_PROGRAMS, isOperationRef, isRestartable, underWayWords, type AgentProposal, type OperatorClient } from "@livepeer/api-client";
// From a file with nothing else to load: this one also answers the API, which draws no pages.
import { UNCONFIRMED_ADDITION, type AddMoneyResult } from "@livepeer/console/add-money";

import { agentConnections } from "../agents";
import { holdApiKeys } from "../api-keys";
import { browserSessions } from "../browser-sessions";
import { holdCharacters } from "../characters";
import { devices } from "../devices";
import { operatorDevices } from "../operator-devices";
import { operators } from "../operators";

const usd = (amount: number) => ({ amount: amount.toFixed(2), currency: "USD" });

/** Why something the engine was asked for didn't happen, in words for an operator. */
export function explain(error: unknown): string {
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
export async function addMoney<T>(amountUsd: number, operationRef: string, add: (amount: { amount: string; currency: string }) => Promise<T>): Promise<AddMoneyResult<T>> {
  if (!isOperationRef(operationRef)) return { ok: false, error: "That addition can't be identified. Reload the page and try again." };
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) return { ok: false, error: "The amount has to be more than nothing." };
  try {
    return { ok: true, value: await add(usd(amountUsd)) };
  } catch (error) {
    if (error instanceof OutcomeUnknown) return { ok: false, error: UNCONFIRMED_ADDITION };
    // The one refusal of a top-up the engine gives no code for.
    if (error instanceof EngineError && error.status === 409 && error.code === null) return { ok: false, error: "There isn't that much funding left to give out. Nothing was added." };
    if (error instanceof EngineError && error.status !== 401 && error.status !== 403) return { ok: false, error: `The engine refused this (${error.code ?? error.status}). Nothing was added.` };
    return { ok: false, error: explain(error) };
  }
}

/** Suspends or resumes someone's account, with everything that stops and starts with it. */
export async function setAccountStatus(client: OperatorClient, actorId: string, status: "active" | "paused"): Promise<void> {
  await client.setActorStatus(actorId, status);
  // A suspended user's apps and browsers sign out on their next request, and so does the console on any phone of theirs.
  if (status === "paused") {
    await devices().revokeAll(actorId);
    await browserSessions().endAll(actorId);
    await operatorDevices().revokeUser(actorId, "suspended");
  }
  // Their API keys stop while they are suspended, and work again once they are resumed.
  await holdApiKeys(actorId, status === "paused");
  await agentConnections().hold(actorId, status === "paused");
  // What they shared is hidden from everyone else for as long.
  await holdCharacters(actorId, status === "paused");
}

/**
 * Makes a change an agent on the team proposed, once a person who may make it themselves approved it. `ref` is the
 * proposal's own, so credit that got no clear answer is added once however often it is approved. `gone` is for one that
 * can never be made now.
 */
export async function carryOut(client: OperatorClient, { change, target, amount }: Pick<AgentProposal, "change" | "target" | "amount">, ref: string): Promise<{ ok: true } | { ok: false; error: string; gone?: true }> {
  try {
    switch (change) {
      case "switch_model_off":
      case "switch_model_on":
        await client.updateCapabilitySetting(target, { enabled: change === "switch_model_on" });
        return { ok: true };
      case "set_markup":
        await client.updateCapabilitySetting(target, { markup: amount });
        return { ok: true };
      case "suspend_account":
      case "resume_account":
        // They may have joined the team since it was proposed.
        if ((await operators().operators()).some(({ user_id }) => user_id === target)) return { ok: false, error: "That account is someone on the team now, so nothing was changed.", gone: true };
        await setAccountStatus(client, target, change === "suspend_account" ? "paused" : "active");
        return { ok: true };
      case "add_credit": {
        const added = await addMoney(amount ?? 0, ref, (money) => client.provider.budgets.topUpAllocation(target, money, ref));
        return added.ok ? { ok: true } : added;
      }
      case "cancel_job":
        return (await client.cancelJob(target)).data.cancelled ? { ok: true } : { ok: false, error: "This job isn't waiting any more, so there is nothing to cancel.", gone: true };
      case "restart_program": {
        if (!isRestartable(target)) return { ok: false, error: "That can’t be restarted from here.", gone: true };
        const { said } = SERVER_PROGRAMS[target];
        // Looked at again here, however it was asked for: a video may have been started since.
        const making = target === "engine" ? (await client.countUnderWay()).data.all : 0;
        if (making > 0) return { ok: false, error: underWayWords(making) };
        const { data: outcome } = await client.restartProgram(target);
        if (outcome === "too_soon") return { ok: false, error: `I restarted ${said} a moment ago. Give it a few minutes before trying again.` };
        return outcome === "restarted" ? { ok: true } : { ok: false, error: `I couldn’t reach ${said} to restart it. Restart it where it’s hosted.` };
      }
    }
  } catch (error) {
    return { ok: false, error: explain(error) };
  }
}
