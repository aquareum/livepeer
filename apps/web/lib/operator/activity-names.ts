import "server-only";

import { isSharedAccount, type OperatorAuditEntry, type OperatorClient } from "@livepeer/api-client";
import { modelWords, sizeWords } from "@livepeer/api-client/makes";
import { adminOpenToAll } from "@livepeer/config";
import type { Named } from "@livepeer/console";

import { ADMIN_PATHS } from "../admin-paths";
import { trustedApps } from "../agents/trusted";
import { instance } from "../instance";
import { operators } from "../operators";
import { teamAgents } from "../team-agents";
import { alertDestinations } from "../webhook";
import { ACTIVITY_WORDS, type Names } from "./activity-words";
import { namesOf } from "./users";

const MODELS: ReadonlySet<string> = new Set(["updateCapability", "operator_set_capability", "operator_set_capability_enabled"]);
const TO_A_PERSON: ReadonlySet<string> = new Set(["setUserStatus", "assignPlan", "topUpUser", "setOperatorRole", "removeOperator", "operator_set_user_status", "operator_assign_plan", "operator_top_up_user", "operator_add_operator", "operator_set_operator_role", "operator_remove_operator"]);
/** Made to a model, a person or a job, which only what was proposed says. */
const BY_AN_AGENT: ReadonlySet<string> = new Set(["agent_change", "chat_change", "approveProposal", "operator_approve_proposal", "decline_proposal"]);

const under = (page: string, id: string) => `${page}/${encodeURIComponent(id)}`;

/**
 * The names behind the ids these changes were made to, each with its page. Whatever can't be read is left out, and a
 * change is then told without it: the record is still worth having. `people` are those the record itself names.
 */
export async function activityNames(client: OperatorClient, entries: ReadonlyArray<OperatorAuditEntry>, people: ReadonlyArray<{ id: string; name: string }>): Promise<Names> {
  const names = new Map<string, Named>();
  const targets = new Set(entries.flatMap(({ target }) => (target ? [target] : [])));
  if (targets.size === 0) return names;
  const kinds = new Set(entries.flatMap(({ operation }) => (operation && Object.hasOwn(ACTIVITY_WORDS, operation) ? [ACTIVITY_WORDS[operation]?.kind] : [])));
  const { provider } = client;
  const read = async (wanted: boolean, list: () => Promise<ReadonlyArray<readonly [id: string, named: Named]>>) => (wanted ? list().catch(() => []) : []);

  const config = await instance();
  const team = adminOpenToAll(config) ? null : new Set((await operators().operators().catch(() => [])).map(({ user_id: id }) => id));
  const personAt = (id: string) => under(team === null || team.has(id) ? ADMIN_PATHS.team : ADMIN_PATHS.customers, id);
  const known = new Map(people.map(({ id, name }) => [id, name]));
  const about = entries.flatMap(({ operation, target, detail }) => {
    if (!operation || !target) return [];
    if (MODELS.has(operation)) return [{ target, model: true }];
    if (TO_A_PERSON.has(operation)) return [{ target, model: false }];
    if (!BY_AN_AGENT.has(operation) || !detail) return [];
    return /\ba model\b/.test(detail) ? [{ target, model: true }] : /\ban account\b/.test(detail) ? [{ target, model: false }] : [];
  });
  for (const { target, model } of about) if (model) names.set(target, { name: [modelWords(target), sizeWords(target)].filter(Boolean).join(", "), href: `${ADMIN_PATHS.models}/${target}` });
  const persons = [...new Set(about.flatMap(({ target, model }) => (model ? [] : [target])))];

  const found = await Promise.all([
    read(kinds.has("keys"), async () => ((await client.listSharedApiKeys()).data ?? []).map(({ id, label, status }) => [id, { name: label, ...(status === "revoked" ? {} : { href: ADMIN_PATHS.api }) }])),
    read(entries.some(({ operation }) => operation === "revokePersonApiKey"), async () => (await client.listPeopleApiKeys()).data.map(({ id, label }) => [id, { name: label }])),
    read(entries.some(({ operation }) => operation === "revokeKey"), async () => (await client.listAccessKeys()).data.map(({ key_id: id, label }) => [id, { name: label }])),
    read(kinds.has("money"), async () => (await provider.budgets.listGrants()).map(({ id, label }) => [id, { name: label, href: ADMIN_PATHS.funding }])),
    read(kinds.has("money") && provider.features.plans, async () => (await provider.plans.listPlans()).map(({ id, name }) => [id, { name, href: ADMIN_PATHS.pricing }])),
    read((kinds.has("money") || kinds.has("people")) && provider.features.workspaces, async () => (await provider.workspaces.list()).map(({ id, name }) => [id, { name, href: under(ADMIN_PATHS.workspaces, id) }])),
    read((kinds.has("money") || kinds.has("people") || kinds.has("keys")) && provider.features.customers, async () => (await provider.customers.list()).map(({ id, name, external_id: own }) => [id, { name: name ?? own, href: under(ADMIN_PATHS.customers, id) }])),
    read(kinds.has("people"), async () => (await client.listPersonInvitations()).data.map(({ id, label }) => [id, { name: label }])),
    read(kinds.has("agents"), async () => (await teamAgents().list()).map(({ id, name }) => [id, { name, href: ADMIN_PATHS.team }])),
    read(kinds.has("settings"), async () => (await trustedApps().list()).map(({ id, name }) => [id, { name, href: ADMIN_PATHS.api }])),
    read(kinds.has("settings"), async () => (await alertDestinations()).map(({ id, name }) => [id, { name }])),
    read(persons.length > 0, async () => [...persons.flatMap((id) => (known.has(id) ? [[id, known.get(id) as string] as const] : [])), ...(await namesOf(client, persons.filter((id) => !known.has(id))).catch(() => new Map<string, string>()))].map(([id, name]) => [id, { name, ...(isSharedAccount(id) ? {} : { href: personAt(id) }) }])),
  ]);
  for (const [id, named] of found.flat()) if (targets.has(id) || !names.has(id)) if (named.name) names.set(id, named);
  return names;
}
