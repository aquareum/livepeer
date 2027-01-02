import "server-only";

import { namedActors, namesOf } from "../operator/users";
import { listStatements, readStatement } from "../operator/statements";
import { timingSafeEqual } from "node:crypto";

import { OPERATOR_ROLE_COPY, isNew, isSharedAccount, operatorCan, type AgentPermission, type ApiClient, type OperatorClient, type OperatorRole, type VerifiedApiKey } from "@livepeer/api-client";
import { sharedKeyLimits } from "@livepeer/config";
import { NextRequest } from "next/server";

import { agentConnections } from "../agents";
import type { Audience } from "../agents/audience";
import { confirmationIn, confirmedUntil, isStudio } from "../agents/confirmation";
import { AGENT_TOKEN_PREFIX } from "../agents/connections";
import { trustedApps } from "../agents/trusted";
import { alerts } from "../alerts";
import { allowApiKey, forgetApiKeys, holdApiKeys, nameBehindKey } from "../api-keys";
import { apiFor, workspaceOf } from "../api";
import { mayChange } from "../auth/fresh";
import { passkeys } from "../passkeys";
import { signInMethodsOf } from "../auth/sign-in-methods";
import { unseal } from "../auth/seal";
import { SESSION_COOKIE, current, readSessionValue, sessionSecret } from "../auth/session";
import { browserSessions } from "../browser-sessions";
import { builderAccess, forgetBuilderKey, lateBuilderKey, newAccounts } from "../builder-keys";
import { devices, mobileEnabled } from "../devices";
import { DEVICE_TOKEN_PREFIX } from "../devices/sessions";
import { env } from "../env";
import { buildOperatorClient, buildReaderClient, operatorRoleOf } from "../operator/client";
import { keptStanding } from "../operator/funding";
import { instance } from "../instance";
import { personInvitations } from "../invitations";
import { operators } from "../operators";
import { teamManagement } from "../operators/manage";
import { TEAM_AGENT_TOKEN_PREFIX, teamAgents } from "../team-agents";
import { serviceAlerts } from "../alerts/service-alerts";
import { jobCancels } from "../team-agents/cancels";
import { jobClaims } from "../team-agents/claims";
import { agentFindings } from "../team-agents/findings";
import { holdCharacters } from "../characters";
import { moderation, resultReports } from "../moderation";
import type { ReportSender } from "../moderation/results";
import { mobileConsoleEnabled, operatorAudit, operatorDevices } from "../operator-devices";
import { OPERATOR_DEVICE_TOKEN_PREFIX } from "../operator-devices/sessions";
import type { OperatorDeviceRecord } from "../operator-devices/store";
import { describeInstance, publicOrigin, requestOrigin } from "./instance";
import { adultShown, agentModelMenu, capabilityLabels, chatAvailability, offeredCatalogue, offeredIn, offeredModels, privacyDescription, studioMediums } from "./labels";
import { ApiError, type Account, type CallingAgent, type CallingKey, type Context, type NewKey, type Via } from "./operations";

/** A page of an app is several requests, and following what is being made is more. A person can't use this up by hand. */
const OWN_APP_REQUESTS_PER_MINUTE = 600;

export interface Caller {
  via: Via;
  client: ApiClient;
  operator: OperatorClient | null;
  /** The caller's role on the team that runs the instance. Null with `operator`. */
  operatorRole: OperatorRole | null;
  account: Account | null;
  /** Who a report from them is from. */
  sender: ReportSender | null;
  /** The operator device session, when the console on a phone is calling. */
  operatorDevice: OperatorDeviceRecord | null;
  /** A browser whose sign-in is too old for an operator's change. */
  signInStale?: boolean;
  /** The agent someone signed in to, when that is what is calling. */
  agent?: CallingAgent;
  /** The API key that is calling, unless it is a shared one. */
  key?: CallingKey | null;
  /** The API key that is calling, shared or not, while it is new. */
  newKey?: NewKey | null;
  /** The agent on the team, when that is what is calling. */
  teamAgent?: { id: string; name: string; permissions: AgentPermission[] };
}

function same(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** A viewer's client holds no admin token: it reads, and could change nothing even if asked. */
const clientFor = (role: OperatorRole): Promise<OperatorClient> => (role === "viewer" ? buildReaderClient() : buildOperatorClient());

/** A key as something with limits. Null for a shared key, which has a budget of its own. */
const spends = ({ id, spending }: VerifiedApiKey): CallingKey | null => spending && { id, limitCredits: spending.limit_credits, dailyLimitCredits: spending.daily_limit_credits };

const ifNew = (key: VerifiedApiKey): NewKey | null => (isNew(key) ? { id: key.id, firstCall: key.first_call } : null);

/** Answers for a guest: the instance's default account, with no one signed in. */
export async function guest(): Promise<Caller> {
  return { via: "guest", client: await apiFor(null), operator: null, operatorRole: null, account: null, sender: null, operatorDevice: null };
}

/**
 * Who is calling the instance API. Accepted, in order: the operator API token (administers the instance),
 * an operator device session from the console on a phone, a device session from the native apps, a user's
 * API key, or a signed-in browser session. Returns null when none is valid. A key whose person is suspended is
 * refused with `account_suspended`, one past its end date with `key_expired`, and one used too fast with `rate_limited`. A device session while the
 * instance serves no apps is refused with `mobile_off`, and an operator device session while it doesn't
 * offer the console on phones with `mobile_console_off`, so an installed app can say why.
 *
 * An operator device session gets the operator client here, but nothing runs for it except through
 * `runOperation`, which holds it to the operations marked for phones, an unlock and a proof per change.
 *
 * An agent on the team gets a client that only reads, and `runOperation` holds it to what agents may see.
 *
 * An agent or an app someone signed in to is let in only at the address its token was given for, which `audience`
 * names: the MCP server or the REST API, and never the other.
 */
export async function authenticate(request: NextRequest, { audience = "api" }: { audience?: Audience } = {}): Promise<Caller | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";

  if (token) {
    const operatorToken = env("OPERATOR_API_TOKEN");
    if (operatorToken && same(token, operatorToken)) {
      // The instance's own token administers it: an owner's reach.
      return { via: "operator_token", client: await apiFor(null), operator: await buildOperatorClient(), operatorRole: "owner", account: null, sender: null, operatorDevice: null };
    }
    if (token.startsWith(OPERATOR_DEVICE_TOKEN_PREFIX)) {
      if (!await mobileConsoleEnabled()) throw new ApiError(403, "This service doesn't offer its console on phones.", "mobile_console_off");
      const session = await operatorDevices().find(token);
      if (!session) return null;
      // The phone's person must still be on the team, and gets the role they have now.
      const role = await operators().role(session.userId);
      if (!role) {
        await operatorDevices().revokeUser(session.userId, "operator role removed");
        return null;
      }
      const user = { id: session.userId, name: session.name, email: session.email };
      return { via: "operator_device", client: await apiFor(user), operator: await clientFor(role), operatorRole: role, account: { user, role: "operator", deviceId: null }, sender: null, operatorDevice: session };
    }
    if (token.startsWith(TEAM_AGENT_TOKEN_PREFIX)) {
      const agent = await teamAgents().find(token);
      if (!agent) return null;
      if (agent.status === "paused") throw new ApiError(403, "An owner of this instance paused this agent. It works again when they resume it.", "agent_paused");
      if (agent.status === "expired") throw new ApiError(401, "This agent's key has expired. An owner of this instance can give it a new one on Team.", "agent_key_expired");
      if (!allowApiKey(agent.id)) throw new ApiError(429, "Too many requests from this agent. Wait a minute.", "rate_limited");
      // It reads with the reader token, as a viewer does, and stands for nobody. What it may do is decided in `runOperation`.
      return { via: "team_agent", teamAgent: { id: agent.id, name: agent.name, permissions: agent.permissions }, client: await apiFor(null), operator: await buildReaderClient(), operatorRole: "viewer", account: null, sender: null, operatorDevice: null };
    }
    if (token.startsWith(DEVICE_TOKEN_PREFIX)) {
      if (!await mobileEnabled()) throw new ApiError(403, "This service doesn't offer its app on phones right now.", "mobile_off");
      const device = await devices().find(token);
      if (!device) return null;
      const user = { id: device.userId, name: device.name, email: device.email };
      // The app works in the account the device session names, if the person still belongs to it.
      const workspaceId = await workspaceOf({ ...user, userId: device.userId, workspaceId: device.workspaceId ?? null });
      // Always `operator: null`, whatever the role: a user's device session never does operator work.
      // The phone never holds the person's engine key: it is kept sealed with the session, and opened here.
      const builderKey = device.builderKey ? unseal<string>(device.builderKey, sessionSecret()) : await lateBuilderKey(device.userId);
      return { via: "device", client: await apiFor(user, "offered", workspaceId, false, builderKey), operator: null, operatorRole: null, account: { user, role: device.role ?? "user", deviceId: device.id }, sender: { id: user.id, workspaceId, key: null }, operatorDevice: null };
    }
    if (token.startsWith(AGENT_TOKEN_PREFIX)) {
      const agent = await agentConnections().find(token);
      if (agent?.audience !== audience) return null;
      if (agent.held) throw new ApiError(403, "This account is suspended, so its agents are too for now. They work again when it is resumed.", "account_suspended");
      if (!allowApiKey(agent.id, agent.person ? OWN_APP_REQUESTS_PER_MINUTE : undefined)) throw new ApiError(429, `Too many requests${agent.person ? "" : " from this agent"}. Wait a minute.`, "rate_limited");
      if (agent.person) {
        // An app the owner runs is the instance's own interface to its people, as the phone apps are: it does what they could do
        // in the browser they signed in from, in the account it was pointed at, and never an operator's work.
        const user = { id: agent.userId, ...agent.person };
        const workspaceId = await workspaceOf({ ...user, userId: agent.userId, workspaceId: agent.workspaceId });
        const role = (await operators().role(agent.userId)) ? "operator" : "user";
        return { via: "app", agent: { id: agent.id, limitCredits: agent.limitCredits, dailyLimitCredits: agent.dailyLimitCredits, studio: isStudio(agent) }, client: await apiFor(user, "offered", workspaceId, false, await lateBuilderKey(agent.userId)), operator: null, operatorRole: null, account: { user, role, deviceId: null, browserId: agent.browserSessionId }, sender: { id: user.id, workspaceId, key: null }, operatorDevice: null };
      }
      // As with a key: it acts as its person, in the workspace it was connected to, and manages nothing about the account.
      const user = { id: agent.userId, name: await nameBehindKey(agent.userId) };
      const workspaceId = await workspaceOf({ ...user, userId: agent.userId, workspaceId: agent.workspaceId });
      // It was let into one workspace. Where its person has left that, it doesn't follow them to another.
      if (agent.workspaceId !== null && workspaceId !== null && workspaceId !== agent.workspaceId) throw new ApiError(403, "The person who connected this agent has left the workspace it worked in. They can connect it again in another.", "workspace_left");
      return { via: "agent", agent: { id: agent.id, limitCredits: agent.limitCredits, dailyLimitCredits: agent.dailyLimitCredits }, client: await apiFor(user, "offered", workspaceId, false, await lateBuilderKey(agent.userId), agent.id), operator: null, operatorRole: null, account: null, sender: { id: user.id, workspaceId, key: null }, operatorDevice: null };
    }
    const key = (await (await apiFor(null)).verifyApiKey(token)).data;
    if (!key) return null;
    if (key.status === "suspended") throw new ApiError(403, "This account is suspended, so its API keys don't work for now. They work again when it is resumed.", "account_suspended");
    if (key.status === "expired") throw new ApiError(401, `This key stopped working on ${new Intl.DateTimeFormat("en", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(new Date(key.expires_at ?? Date.now()))} UTC. Whoever manages it can give it a later end date or replace it on the API page.`, "key_expired");
    if (key.user_id) {
      if (!allowApiKey(key.id, isSharedAccount(key.user_id) ? sharedKeyLimits(await instance()).requestsPerMinute : undefined)) throw new ApiError(429, "Too many requests with this key. Wait a minute.", "rate_limited");
      // The key acts as the person who made it, in their own account, and what it runs is paid for with the
      // engine key the instance keeps for them. `account` stays null: a key manages nothing about the account.
      const user = { id: key.user_id, name: await nameBehindKey(key.user_id) };
      // One made in the team's workspace spends from there while its person is in it. Any other is for their own.
      const workspaceId = await workspaceOf({ userId: user.id, name: user.name, workspaceId: key.workspace_id ?? user.id });
      if (key.workspace_id !== null && workspaceId !== key.workspace_id) throw new ApiError(403, "The person who made this key has left the workspace it spends from.", "workspace_left");
      return { via: "api_key", key: spends(key), newKey: ifNew(key), client: await apiFor(user, "offered", workspaceId, false, await lateBuilderKey(key.user_id), key.id, null, key.models), operator: null, operatorRole: null, account: null, sender: { id: user.id, workspaceId, key: key.label }, operatorDevice: null };
    }
    // No person stands behind a workspace's key. It works in that workspace: its money, its library.
    if (!allowApiKey(key.id)) throw new ApiError(429, "Too many requests with this key. Wait a minute.", "rate_limited");
    return { via: "api_key", key: spends(key), newKey: ifNew(key), client: await apiFor(null, "offered", key.workspace_id, key.workspace_id !== null, null, key.id, null, key.models), operator: null, operatorRole: null, account: null, sender: { id: key.id, workspaceId: key.workspace_id, key: key.label }, operatorDevice: null };
  }

  const session = await current(await readSessionValue(request.cookies.get(SESSION_COOKIE)?.value));
  if (!session) return null;
  const user = { id: session.userId, name: session.name, email: session.email };
  const role = await operatorRoleOf(session);
  const workspaceId = await workspaceOf(session);
  return {
    via: "browser",
    // As the web's own pages do: the account the session is working in.
    client: await apiFor(user, "offered", workspaceId, false, session.builderKey ?? (await lateBuilderKey(session.userId))),
    operator: role ? await clientFor(role) : null,
    operatorRole: role,
    account: { user, role: session.role, deviceId: null, browserId: session.id },
    sender: { id: user.id, workspaceId, key: null },
    operatorDevice: null,
    ...(role && !mayChange(session) ? { signInStale: true } : {}),
  };
}

/** Whether a request carries the token of someone who signed in to an app the owner runs, which `authenticate` then checks. Studio is one, and works with the API off for everyone else. */
export const carriesAppToken = (request: NextRequest): boolean => (request.headers.get("authorization") ?? "").slice(7).trim().startsWith(AGENT_TOKEN_PREFIX);

/** Whether a request carries a device session of either kind, so the API can serve it while the API surface itself is off. */
export function carriesDeviceToken(request: NextRequest): boolean {
  const token = (request.headers.get("authorization") ?? "").slice(7).trim();
  return token.startsWith(DEVICE_TOKEN_PREFIX) || token.startsWith(OPERATOR_DEVICE_TOKEN_PREFIX);
}

/** Everything an operation is given besides its caller, built once per request. */
/**
 * Who an API key stands for, at an address that takes keys and nothing else. Null for any other token. The request
 * is made again with the key alone, so a browser's cookie is never looked at: a page elsewhere could send one.
 */
export async function keyCaller(request: NextRequest, key: string): Promise<Caller | null> {
  const caller = await authenticate(new NextRequest(request.url, { headers: { authorization: `Bearer ${key}` } }));
  return caller?.via === "api_key" ? caller : null;
}

export async function requestContext(request: NextRequest, caller: Caller): Promise<Context> {
  return { ...caller, agent: caller.agent ?? null, can: (action) => caller.operatorRole !== null && operatorCan(caller.operatorRole, action), devices: devices(), operatorDevices: operatorDevices(), signInMethods: { of: signInMethodsOf }, passkeys: { list: async (userId) => passkeys().list(userId, new URL(await publicOrigin(request)).hostname), remove: (userId, id) => passkeys().remove(userId, id), forget: (userId) => passkeys().forget(userId) }, audit: operatorAudit(), alerts: alerts(), team: teamManagement(), teamAgents: teamAgents(), jobClaims: jobClaims(), jobCancels: jobCancels(), findings: agentFindings(), serviceAlerts: serviceAlerts(), moderation: moderation(), results: resultReports(), describeRole: (role) => OPERATOR_ROLE_COPY[role], nameActors: namedActors, newAccounts: async () => ({ start: await newAccounts(), live: (await builderAccess()) !== null }), funds: () => keptStanding().catch(() => null), forgetBuilderKey, browsers: browserSessions(), confirmation: { until: confirmedUntil, read: (code, verifier) => confirmationIn(code, verifier, sessionSecret()), note: (sessionId, at) => browserSessions().confirm(sessionId, at) }, agents: agentConnections(), trustedApps: { ...trustedApps(), add: async (actor, input) => trustedApps().add(actor, input, await publicOrigin(request)) }, holdApiKeys, holdCharacters, namesOf: async (ids) => (caller.operator ? namesOf(caller.operator, ids) : new Map<string, string>()), forgetApiKeys, statements: { list: listStatements, read: readStatement }, forgetInvitation: async (userId) => void (await personInvitations().forget(userId)), instance: await describeInstance(requestOrigin(request)), owners: async () => (await operators().operators()).filter(({ role }) => role === "owner").map(({ name, email }) => ({ name, email })), offeredIn: (place) => offeredIn(caller.client, place), catalogue: () => offeredCatalogue(caller.client, caller.sender?.workspaceId ?? null), models: () => offeredModels(caller.client), adultShown: () => adultShown(caller.client, caller.account), labels: capabilityLabels, agentModelMenu: () => agentModelMenu(caller.client), chatAvailability: () => chatAvailability(caller.client), studioMediums: () => studioMediums(caller.client), privacy: privacyDescription };
}
