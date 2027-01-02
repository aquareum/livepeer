import type { OperatorAuditEntry } from "@livepeer/api-client";
import type { ActivityKind, Named, Story } from "@livepeer/console";

import { FAILED } from "../operator-devices/failed.ts";
import { isTeamAgentId } from "../team-agents/ids.ts";

/** What is known by its id: a key, a fund, a person. */
export type Names = ReadonlyMap<string, Named>;

/** A change as its words need it. `detail` is null for one that failed, since it then says why and not what. */
interface Made {
  /** What it was made to, by name, or `otherwise` where nobody knows it any more. */
  it: (otherwise: string) => string | Named;
  detail: string | null;
  names: Names;
  target: string | null;
}

interface Said {
  /** The verb as it happened and as it was tried: "added", "add". */
  did: readonly [past: string, tried: string];
  rest?: ReadonlyArray<string | Named>;
  /** What several are called, where telling them as one loses nothing. */
  things?: string;
  more?: Story["more"];
}

interface Words {
  kind: ActivityKind;
  say: (made: Made) => Said;
  /** Set where what it was made to is recorded by its name and not an id. */
  byName?: true;
}

const money = (detail: string | null): string | null => /\$[\d,]+(?:\.\d+)?/.exec(detail ?? "")?.[0] ?? null;
const after = (detail: string | null, start: RegExp): string | null => {
  const found = detail && start.exec(detail);
  return found ? detail.slice(found.index + found[0].length).replace(/\.$/, "").trim() || null : null;
};
const paused = (detail: string | null): boolean | null => (detail === null ? null : /paus|suspend|inactive/i.test(detail));
const role = (detail: string | null): string => {
  const found = /owner|member|viewer/.exec(detail ?? "")?.[0];
  return found ? `${found === "owner" ? "an" : "a"} ${found}` : "";
};
const asRole = (detail: string | null): string => (role(detail) ? ` as ${role(detail)}` : "");
/** What an entry about an agent starts with: "Night watch: approved to …". */
const agentIn = (detail: string | null): Named | null => {
  const at = detail?.indexOf(": ") ?? -1;
  return at > 0 ? { name: (detail as string).slice(0, at) } : null;
};

const key = (kind: ActivityKind, past: string, tried: string, things: string): Words => ({ kind, say: ({ it }) => { const of = it("a key"); return { did: [past, tried], rest: typeof of === "string" ? [of] : ["the key ", of], things }; } });
const simple = (kind: ActivityKind, past: string, tried: string, rest = ""): Words => ({ kind, say: () => ({ did: [past, tried], rest: [rest] }) });

const credit = (otherwise: string): Words => ({ kind: "money", say: ({ it, detail }) => ({ did: ["added", "add"], rest: [`${money(detail) ?? "credit"} to `, it(otherwise)] }) });
const plan = (otherwise: string): Words => ({
  kind: "money",
  say: ({ it, detail, names }) => {
    const id = after(detail, /^(?:Plan changed to|plan) /);
    if (id) return { did: ["moved", "move"], rest: [it(otherwise), " to the plan ", names.get(id) ?? { name: id }] };
    return /taken away/.test(detail ?? "") ? { did: ["took", "take"], rest: [it(otherwise), " off their plan"] } : { did: ["changed", "change"], rest: ["the plan of ", it(otherwise)] };
  },
});
const standing = (otherwise: string): Words => ({
  kind: "people",
  say: ({ it, detail }) => {
    const off = paused(detail);
    return { did: off === null ? ["changed", "suspend or resume"] : off ? ["suspended", "suspend"] : ["resumed", "resume"], rest: [it(otherwise)] };
  },
});
const model: Words = {
  kind: "service",
  say: ({ it, detail }) => {
    const on = /switched on/i.test(detail ?? "") ? "on" : /switched off/i.test(detail ?? "") ? "off" : null;
    const markup = /markup (\d[\d.]*\d|\d)/i.exec(detail ?? "")?.[1];
    if (on) return { did: [`switched ${on}`, `switch ${on}`], rest: [it("a model"), ...(markup ? [` and set its markup to ${markup}`] : [])], ...(markup ? {} : { things: "models" }) };
    if (markup) return { did: ["set", "set"], rest: ["the markup on ", it("a model"), ` to ${markup}`] };
    if (/markup back/i.test(detail ?? "")) return { did: ["put", "put"], rest: [it("a model"), " back to the usual markup"] };
    return { did: ["changed", "change"], rest: [it("a model")] };
  },
};
const resetModels = simple("service", "reset", "reset", "every model to how this instance was set up");
const cancelled: Words = { kind: "service", say: () => ({ did: ["cancelled", "cancel"], rest: ["a job"], things: "jobs" }) };
const report: Words = {
  kind: "service",
  say: ({ detail }) => {
    if (/hidden/i.test(detail ?? "")) return { did: ["hid", "hide"], rest: ["a reported character"] };
    if (/removed|deleted/i.test(detail ?? "")) return { did: ["deleted", "delete"], rest: ["a reported result"] };
    return /dismissed/i.test(detail ?? "") ? { did: ["dismissed", "dismiss"], rest: ["a report"], things: "reports" } : { did: ["decided", "decide"], rest: ["a report"] };
  },
};
const invited: Words = { kind: "people", say: ({ detail }) => ({ did: ["invited", "invite"], rest: [`someone to the team${asRole(detail)}`] }) };
const withdrew: Words = { kind: "people", say: () => ({ did: ["withdrew", "withdraw"], rest: ["an invitation to the team"], things: "invitations to the team" }) };
const letIn: Words = {
  kind: "people",
  say: ({ it, detail }) => {
    const uses = Number(/^\d+$/.exec(detail ?? "")?.[0]);
    const link = it("a link for new people");
    return { did: ["made", "make"], rest: [...(typeof link === "string" ? [link] : ["the invitation ", link]), ...(uses ? [`, for ${uses === 1 ? "one person" : `up to ${uses} people`}`] : [])] };
  },
};
const stopLettingIn: Words = { kind: "people", say: ({ it }) => { const link = it("an invitation for new people"); return { did: ["withdrew", "withdraw"], rest: typeof link === "string" ? [link] : ["the invitation ", link], things: "invitations" }; } };
const setRole: Words = { kind: "people", say: ({ it, detail }) => (detail === "none" ? { did: ["took", "take"], rest: ["the console away from ", it("someone")] } : role(detail) ? { did: ["made", "make"], rest: [it("someone"), ` ${role(detail)}`] } : { did: ["changed", "change"], rest: ["the role of ", it("someone")] }) };
const removed: Words = { kind: "people", say: ({ it, detail }) => (detail === "left" ? { did: ["left", "leave"], rest: ["the team"] } : { did: ["removed", "remove"], rest: [it("someone"), " from the team"] }) };
const phone: Words = { kind: "people", say: () => ({ did: ["revoked", "revoke"], rest: ["a console phone"], things: "console phones" }) };
const everyPhone = simple("people", "revoked", "revoke", "every console phone");
const trusted: Words = { kind: "settings", say: ({ it }) => { const app = it("an app"); return { did: ["let", "let"], rest: [app, " sign people in"] }; } };
const untrusted: Words = { kind: "settings", say: ({ it }) => ({ did: ["stopped", "stop"], rest: [it("an app"), " signing people in"] }) };

/** An agent, which its own entries name first. */
const agent = (said: (it: string | Named, rest: string | null) => Said): Words => ({ kind: "agents", say: ({ it, detail }) => { const named = agentIn(detail); const known = it("an agent"); return said(typeof known === "string" && named ? named : known, named && detail ? detail.slice(named.name.length + 2) : null); } });
const agentAdded = agent((it) => ({ did: ["added", "add"], rest: ["the agent ", it, " to the team"] }));
const agentStanding = agent((it, rest) => { const off = paused(rest); return { did: off === null ? ["changed", "pause or resume"] : off ? ["paused", "pause"] : ["resumed", "resume"], rest: [it] }; });
const agentMay = agent((it, rest) => ({ did: ["changed", "change"], rest: ["what ", it, " can do"], ...(rest ? { more: [["Now", rest.charAt(0).toUpperCase() + rest.slice(1)]] } : {}) }));
const agentKey = agent((it) => ({ did: ["gave", "give"], rest: [it, " a new key"] }));
/** One taken off is no longer known by its id, and its entry is its name. */
const agentRemoved: Words = { kind: "agents", say: ({ it, detail }) => ({ did: ["removed", "remove"], rest: ["the agent ", detail && detail !== "Agent removed." ? { name: detail } : it("an agent"), " from the team"] }) };

/** "switch off a model", with the model's own name in it. */
const filledIn = (words: string, it: Made["it"]): ReadonlyArray<string | Named> => {
  const found = /\ban? (?:model|account)\b/.exec(words);
  return found ? [words.slice(0, found.index), it(found[0]), words.slice(found.index + found[0].length)] : [words];
};
/** A change told by what was written of it: "switched off a model". */
const madeWords: Words["say"] = ({ it, detail }) => {
  const [, verb = "changed", rest = "something"] = /^(\w+(?: (?:on|off)\b)?) (.*)$/.exec(detail ?? "") ?? [];
  return { did: [verb, "change"], rest: filledIn(rest, it) };
};
const answered = (past: string, tried: string, start: RegExp): Words => ({
  kind: "agents",
  say: ({ it, detail }) => {
    const asked = after(detail, start);
    const by = agentIn(detail);
    return { did: [past, tried], rest: by && asked ? [by, "’s request to ", ...filledIn(asked, it)] : ["an agent’s request"] };
  },
});
const approved = answered("approved", "approve", /: approved to /);
const doneWith = agent((it, title) => ({ did: ["marked", "mark"], rest: title ? ["what ", it, " found as done"] : ["what an agent found as done"], ...(title ? { more: [["What it found", title]] } : {}) }));

/**
 * How each change is told, by the name it is recorded under. The console's own changes and the API's can have a name
 * each for the same thing. One that isn't here is told by its name, and a test fails until it is.
 */
export const ACTIVITY_WORDS: Readonly<Record<string, Words>> = {
  topUpUser: credit("someone"), operator_top_up_user: credit("someone"), topUpWorkspace: credit("a workspace"),
  assignPlan: plan("someone"), operator_assign_plan: plan("someone"), assignWorkspacePlan: plan("a workspace"),
  savePlan: { kind: "money", say: ({ detail }) => { const name = after(detail, /^Plan saved: /); return { did: ["saved", "save"], rest: name ? ["the plan ", { name }] : ["a plan"] }; } },
  saveCreditPack: simple("money", "saved", "save", "a credit pack"),
  saveTopUpRange: simple("money", "changed", "change", "how much people can add at once"),
  updateBilling: { kind: "money", say: ({ detail }) => { const what = after(detail, /^Billing saved: /); return { did: ["changed", "change"], rest: ["the billing settings"], ...(what ? { more: [["Changed", what]] } : {}) }; } },
  refundPayment: simple("money", "refunded", "refund", "a payment"),
  createGrant: { kind: "money", say: ({ detail }) => { const name = /^Fund added: (.*), \$/.exec(detail ?? "")?.[1]; return { did: ["added", "add"], rest: [...(name ? ["the fund ", { name }] : ["a fund"]), ...(money(detail) ? [` with ${money(detail)}`] : [])] }; } },
  operator_create_grant: { kind: "money", say: ({ detail }) => ({ did: ["added", "add"], rest: [`a fund${money(detail) ? ` with ${money(detail)}` : ""}`] }) },
  fundGrant: { kind: "money", say: ({ it, detail }) => ({ did: ["added", "add"], rest: [`${money(detail) ?? "money"} to `, it("your funding")] }) },
  chooseFirstLimit: { kind: "money", say: ({ detail }) => ({ did: ["chose", "choose"], rest: [money(detail) ? `${money(detail)} to start with` : "how much to start with"] }) },
  buyEth: { kind: "money", say: ({ detail }) => ({ did: ["bought", "buy"], rest: [money(detail) ? `${money(detail)} of ETH` : "ETH"] }) },
  chooseTopUp: { kind: "money", say: ({ detail }) => ({ did: ["asked", "ask"], rest: [`where to send ${money(detail) ? `${money(detail)} of ETH` : "ETH"}`] }) },
  startCardPayment: { kind: "money", say: ({ detail }) => ({ did: ["went", "go"], rest: [`to pay ${money(detail) ? `${money(detail)} ` : ""}by card`] }) },
  takeEthBack: { kind: "money", say: () => ({ did: ["stopped", "stop"], rest: ["jobs and asked for all the ETH back"] }) },
  startPayments: { kind: "money", say: () => ({ did: ["started", "start"], rest: ["payments again"] }) },
  // No longer a change of its own, but still in the record of those who made it.
  spendDeposit: { kind: "money", say: ({ detail }) => ({ did: ["let", "let"], rest: [`jobs use ${money(detail) ?? ""}${money(detail) ? " more of" : "more of"} the wallet`] }) },
  setNewAccounts: { kind: "money", say: ({ detail }) => ({ did: ["set", "set"], rest: [money(detail) ? `new people to start with ${money(detail)}` : "what new people start with"] }) },
  setCustomerLimit: { kind: "money", say: ({ it, detail }) => (/taken away/.test(detail ?? "") ? { did: ["took", "take"], rest: ["away the spending limit of ", it("a customer")] } : { did: ["set", "set"], rest: ["the spending limit of ", it("a customer"), ...(money(detail) ? [` to ${money(detail)}`] : [])] }) },

  createSharedApiKey: { kind: "keys", byName: true, say: ({ target, detail }) => ({ did: ["made", "make"], rest: [...(target ? ["the key ", { name: target }] : ["a key"]), ...(money(detail) ? [` with a budget of ${money(detail)}`] : [])] }) },
  addToSharedApiKey: { kind: "keys", say: ({ it, detail }) => { const of = it("a key"); return { did: ["added", "add"], rest: [`${money(detail) ?? "budget"} to `, ...(typeof of === "string" ? [of] : ["the key ", of])] }; } },
  changeSharedApiKey: key("keys", "changed", "change", "keys"), replaceSharedApiKey: key("keys", "replaced", "replace", "keys"),
  revokeSharedApiKey: key("keys", "revoked", "revoke", "keys"), revokePersonApiKey: key("keys", "revoked", "revoke", "keys"), revokeKey: key("keys", "revoked", "revoke", "keys"),
  issueKey: simple("keys", "made", "make", "an engine key"),
  setKeyRules: { kind: "keys", say: ({ detail }) => { const rules = after(detail, /^Rules saved: /); return { did: ["changed", "change"], rest: ["the rules for personal keys"], ...(rules ? { more: [["Rules", rules]] } : {}) }; } },
  setKeyNotices: key("keys", "turned on notices for", "turn on notices for", "keys"), removeKeyNotices: key("keys", "turned off notices for", "turn off notices for", "keys"), testKeyNotices: key("keys", "sent a test notice for", "send a test notice for", "keys"),
  createCustomerKey: { kind: "keys", say: ({ it }) => ({ did: ["made", "make"], rest: ["a key for ", it("a customer")] }) },
  revokeCustomerKey: { kind: "keys", say: ({ it }) => ({ did: ["revoked", "revoke"], rest: ["a key of ", it("a customer")] }) },

  setUserStatus: standing("someone"), operator_set_user_status: standing("someone"), setWorkspaceStatus: standing("a workspace"),
  createCompanyWorkspace: simple("people", "made", "make", "a workspace"), addToWorkspace: simple("people", "added someone to", "add someone to", "a workspace"), setMemberLimit: simple("people", "changed", "change", "what someone may spend in a workspace"), removeFromWorkspace: simple("people", "took someone out of", "take someone out of", "a workspace"),
  createCustomer: simple("people", "added", "add", "a customer"),
  setCustomerStatus: { kind: "people", say: ({ it, detail }) => ({ did: ["made", "make"], rest: [it("a customer"), detail === null ? " active or inactive" : paused(detail) ? " inactive" : " active"] }) },
  createPersonInvitation: letIn, operator_create_person_invitation: letIn, revokePersonInvitation: stopLettingIn, operator_revoke_person_invitation: stopLettingIn,
  inviteToCompany: invited, revokeCompanyInvitation: withdrew,
  inviteOperator: invited, operator_create_invitation: invited, revokeInvitation: withdrew, operator_revoke_invitation: withdrew,
  accept_operator_invitation: { kind: "people", say: ({ detail }) => ({ did: ["joined", "join"], rest: [`the team${asRole(detail)}`] }) },
  claim_instance: simple("people", "set up", "set up", "this instance, as its first owner"),
  operator_add_operator: { kind: "people", say: ({ it, detail }) => ({ did: ["added", "add"], rest: [it("someone"), ` to the team${asRole(detail)}`] }) },
  setOperatorRole: setRole, operator_set_operator_role: setRole, removeOperator: removed, operator_remove_operator: removed,
  revokeOperatorPhone: phone, operator_revoke_device: phone, revokeAllOperatorPhones: everyPhone, operator_revoke_all_devices: everyPhone,
  setUpPasskey: { kind: "people", say: ({ detail }) => { const where = after(detail, /^Added in /); return { did: ["set up", "set up"], rest: [`a passkey${where ? ` in ${where}` : ""}`] }; } },
  removePasskey: simple("people", "removed", "remove", "a passkey"), operator_remove_passkey: simple("people", "removed", "remove", "a passkey"),

  addTeamAgent: agentAdded, operator_add_team_agent: agentAdded, setTeamAgentPaused: agentStanding, operator_set_team_agent_status: agentStanding,
  setTeamAgentPermissions: agentMay, operator_set_team_agent_permissions: agentMay, replaceTeamAgentKey: agentKey, operator_replace_team_agent_key: agentKey,
  removeTeamAgent: agentRemoved, operator_remove_team_agent: agentRemoved,
  agent_change: { kind: "agents", say: madeWords },
  makeChatChange: simple("service", "made", "make", "a change from Chat"),
  chat_change: { kind: "service", say: madeWords },
  approveProposal: approved, operator_approve_proposal: approved, decline_proposal: answered("declined", "decline", /: declined to /),
  closeFinding: doneWith, operator_close_finding: doneWith,

  installUpdate: { kind: "service", say: ({ detail }) => ({ did: ["started", "start"], rest: [`an update${/ to \d+\.\d+\.\d+/.exec(detail ?? "")?.[0] ?? ""}`] }) },
  cancelUpdate: simple("service", "cancelled", "cancel", "an update"),
  cancelJob: cancelled, operator_cancel_job: cancelled, retryJob: simple("service", "retried", "retry", "a job"),
  updateCapability: model, operator_set_capability: model, operator_set_capability_enabled: model, resetCapabilities: resetModels, operator_reset_capabilities: resetModels,
  setOperatorBlocked: { kind: "service", byName: true, say: ({ target, detail }) => ({ did: detail === null ? ["changed", "block or allow"] : /allowed/.test(detail) ? ["allowed", "allow"] : ["blocked", "block"], rest: ["the GPU operator ", { name: hostOf(target) }] }) },
  resolveReport: report, operator_resolve_report: report, resolveResultReport: report, operator_resolve_result_report: report,

  saveInstanceSettings: { kind: "settings", say: ({ detail }) => ({ did: ["changed", "change"], rest: [after(detail, /^Changed /) ?? "the settings"] }) },
  resetInstanceSettings: simple("settings", "reset", "reset", "the settings to how this instance was set up"),
  trustApp: trusted, operator_trust_app: trusted, stopTrustingApp: untrusted, operator_stop_trusting_app: untrusted,
  addDestination: { kind: "settings", say: ({ detail }) => { const to = after(detail, /also go to /); return { did: ["sent", "send"], rest: [`the team’s alerts to ${to ?? "another place"} too`] }; } },
  removeDestination: { kind: "settings", say: ({ it }) => ({ did: ["stopped", "stop"], rest: ["sending alerts to ", it("one of the team’s places")] }) },
  chooseDestinationAlerts: { kind: "settings", say: ({ it }) => ({ did: ["chose", "choose"], rest: ["which alerts go to ", it("one of the team’s places")] }) },
  testDestination: { kind: "settings", say: ({ it }) => ({ did: ["sent", "send"], rest: ["a test alert to ", it("one of the team’s places")] }) },
};

function hostOf(url: string | null): string {
  try {
    return new URL(url ?? "").host;
  } catch {
    return url ?? "unknown";
  }
}

/** Every kind of change, as the API names them. */
export const ACTIVITY_KINDS_READ: ReadonlyArray<ActivityKind> = [...new Set(Object.values(ACTIVITY_WORDS).map(({ kind }) => kind))];

/** The names the changes of these kinds are recorded under. */
export const operationsOf = (kinds: ReadonlyArray<ActivityKind>): string[] => Object.entries(ACTIVITY_WORDS).flatMap(([name, { kind }]) => (kinds.includes(kind) ? [name] : []));

/** A change nobody wrote words for: "cancelJob" and "operator_cancel_job" are both "cancel job". */
const plainly = (operation: string): string => operation.replace(/^operator_/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();

/** Tells a change as a sentence, naming what is known by its id and never showing the id itself. */
export function storyOf(entry: OperatorAuditEntry, names: Names): Story {
  const operation = entry.operation ?? "";
  const words = Object.hasOwn(ACTIVITY_WORDS, operation) ? ACTIVITY_WORDS[operation] : undefined;
  const failure = entry.detail?.startsWith(FAILED) ? entry.detail.slice(FAILED.length) : null;
  const about = entry.target ? (names.get(entry.target) ?? null) : null;
  // One an agent was behind says what was tried after "failed: ", not why it failed.
  const tried = failure !== null && /^.+: approved to /.test(failure) ? failure : null;
  const byAgent = (operation === "agent_change" || operation === "chat_change") && failure !== null;
  const detail = failure === null ? entry.detail : tried;
  const made: Made = { it: (otherwise) => about ?? otherwise, detail, names, target: entry.target };
  const said: Said = byAgent ? { did: ["", ""], rest: filledIn(failure, made.it) } : words ? words.say(made) : { did: ["made", "make"], rest: [`a change: ${plainly(operation)}`] };
  const verb = failure === null ? `${said.did[0]} ` : byAgent ? "tried to " : `tried to ${said.did[1]} `;
  const why = tried || byAgent ? "It didn’t go through." : failure;
  return {
    id: entry.id,
    at: entry.at,
    who: { id: entry.user_id, name: entry.user_name, agent: isTeamAgentId(entry.user_id) },
    kind: changedByAgent(operation, entry.detail) ?? words?.kind ?? null,
    said: joined([verb, ...(said.rest ?? [])]),
    failed: why === null ? null : sentence(why),
    phone: entry.device_name,
    target: words?.byName ? null : entry.target,
    more: said.more ?? [],
    many: said.things ? { did: said.did[0], things: said.things } : null,
    about,
  };
}

const PROPOSED: ReadonlySet<string> = new Set(["agent_change", "chat_change", "approveProposal", "operator_approve_proposal", "decline_proposal"]);

/** What an agent's change was really to, so that its mark says that. It is still found under agents. */
const changedByAgent = (operation: string, detail: string | null): ActivityKind | null => (!PROPOSED.has(operation) || !detail ? null : /\$/.test(detail) ? "money" : /\ban account\b/.test(detail) ? "people" : /\ba (?:model|job)\b/.test(detail) ? "service" : null);

const sentence = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`.replace(/([^.!?])$/, "$1.").replace(/'/g, "’");

/** Words side by side as one, with none left empty. */
function joined(parts: ReadonlyArray<string | Named>): Array<string | Named> {
  const said: Array<string | Named> = [];
  for (const part of parts) {
    const last = said.at(-1);
    if (typeof part === "string" && typeof last === "string") said[said.length - 1] = last + part;
    else if (part !== "") said.push(part);
  }
  const last = said.at(-1);
  if (typeof last === "string") said[said.length - 1] = last.trimEnd();
  return said;
}
