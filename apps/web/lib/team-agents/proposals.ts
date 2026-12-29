import "server-only";

import { AGENT_CHANGES, PROPOSALS, PROPOSAL_CHANGES, RESTARTS, SERVER_PROGRAMS, isRestartable, takesAmount, type AgentProposal, type OperatorClient, type ProposalTarget } from "@livepeer/api-client";

import { buildReaderClient } from "../operator/client";
import { namesOf } from "../operator/users";
import { operators } from "../operators";
import { capabilityLabels } from "../public-api/labels";
import type { ProposedChange } from "../public-api/operations";
import { FindingRefused } from "./refused";

/** The most credit one proposal can ask for. Whoever approves it sees the amount, and a slip of a zero shouldn't get that far. */
export const CREDIT_MAX_USD = 1000;
const MARKUP_MAX = 100;
const JOBS_LOOKED_AT = 500;

const invalid = (message: string) => new FindingRefused(message, "invalid_proposal");
const already = (message: string) => new FindingRefused(message, "nothing_to_change");

/**
 * What an agent asked to propose, held to what can be done: a change there is, to something that is there, that would
 * change something. Whoever is asked to approve it is never sent after a name an agent made up. `client` only reads.
 */
export async function proposed(client: OperatorClient, typed: { change: unknown; target: unknown; amount: unknown }): Promise<ProposedChange> {
  const change = PROPOSAL_CHANGES.find((entry) => entry === typed.change);
  if (!change) throw invalid(`change is one of ${AGENT_CHANGES.join(", ")}.`);
  const target = typeof typed.target === "string" ? typed.target.trim() : "";
  if (!target) throw invalid("target is what the change is made to: a model's app, an account's actor_id or a job's id.");
  const amount = takesAmount(change) ? Number(typed.amount) : null;
  if (change === "add_credit" && !((amount ?? 0) >= 0.01 && (amount ?? 0) <= CREDIT_MAX_USD)) throw invalid(`amount is US dollars, up to ${CREDIT_MAX_USD}.`);
  if (change === "set_markup" && !((amount ?? 0) >= 1 && (amount ?? 0) <= MARKUP_MAX)) throw invalid(`amount is the markup, from 1 to ${MARKUP_MAX}.`);

  switch (PROPOSALS[change].target) {
    case "model": {
      // A model sold by size goes by the name before the dashes too, which stands for every size.
      if (!(await client.listOfferings()).data.some(({ app }) => app === target || app.startsWith(`${target}--`))) throw invalid("There is no such model. Use its app from operator_list_capabilities.");
      const setting = (await client.getCapabilitySetting(target)).data;
      if (change === "set_markup" ? setting.markup === amount : setting.enabled === (change === "switch_model_on")) throw already("The model is set that way already.");
      break;
    }
    case "account": {
      const account = (await client.listActors()).data.find(({ actor_id }) => actor_id === target);
      if (!account) throw invalid("There is no such account. Use an actor_id from operator_list_jobs.");
      if (change !== "add_credit" && (account.allocation?.status === "paused") === (change === "suspend_account")) throw already("The account is that way already.");
      if (change !== "add_credit" && (await operators().operators()).some(({ user_id }) => user_id === target)) throw invalid("That account is someone on the team. Tell the team what you found instead.");
      break;
    }
    case "job":
      if (!(await client.listJobs(JOBS_LOOKED_AT)).data.some(({ id, state }) => id === target && state === "queued")) throw already("That job isn't waiting, so there is nothing to cancel.");
      break;
    case "program":
      if (!(await client.listRestartable()).data.some((program) => program === target)) throw invalid("There is nothing by that name to restart.");
      break;
  }
  return { change, target, amount: amount === null ? null : Math.round(amount * 100) / 100 };
}

/** Proposals in words for a person, with the names of what they are about. Names are read each time and never kept. */
export async function described(changes: ReadonlyArray<ProposedChange & Pick<AgentProposal, "decision">>): Promise<AgentProposal[]> {
  const about = (kind: ProposalTarget) => changes.filter(({ change }) => PROPOSALS[change].target === kind).map(({ target }) => target);
  const [models, accounts, jobs] = await Promise.all([modelNames(about("model")), accountNames(about("account")), jobNames(about("job"))]);
  return changes.map((each) => {
    const { asks, did, effect } = PROPOSALS[each.change];
    if (isRestartable(each.target)) return { ...each, asks: asks(SERVER_PROGRAMS[each.target].said, 0), did: did(SERVER_PROGRAMS[each.target].said, 0), effect: RESTARTS[each.target] };
    const name = models.get(each.target) ?? accounts.get(each.target) ?? jobs.get(each.target) ?? each.target;
    return { ...each, asks: asks(name, each.amount ?? 0), did: did(name, each.amount ?? 0), effect };
  });
}

async function modelNames(apps: string[]): Promise<Map<string, string>> {
  if (apps.length === 0) return new Map();
  const labels = await capabilityLabels().catch(() => []);
  return new Map(apps.flatMap((app) => ((label) => (label ? [[app, label.name] as const] : []))(labels.find((entry) => entry.app === app) ?? labels.find((entry) => entry.app.startsWith(`${app}--`)))));
}

/** A job has only an id nobody would know, so it goes by what it makes: "a Text to video job". */
async function jobNames(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const jobs = await (await buildReaderClient()).listJobs(JOBS_LOOKED_AT).then(({ data }) => data, () => []);
  const apps = new Map(jobs.map(({ id, app }) => [id, app]));
  const models = await modelNames(ids.flatMap((id) => apps.get(id) ?? []));
  return new Map(ids.map((id) => {
    const model = models.get(apps.get(id) ?? "");
    return [id, model ? `${/^[aeiou]/i.test(model) ? "an" : "a"} ${model} job` : "a job"];
  }));
}

async function accountNames(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const client = await buildReaderClient();
  const [actors, people] = await Promise.all([client.listActors().then(({ data }) => data, () => []), namesOf(client, ids).catch(() => new Map<string, string>())]);
  return new Map(ids.map((id) => {
    const actor = actors.find(({ actor_id }) => actor_id === id);
    return [id, people.get(id) ?? actor?.label ?? actor?.name ?? id];
  }));
}
