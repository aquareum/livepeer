import "server-only";

import { seal, unseal } from "../auth/seal";
import { audienceAddress, audienceOf, type Audience } from "./audience";
import { clientOf, redirectAllowed, type AgentClient } from "./clients";

/** An agent's request to be let in, once it has been checked. */
export interface AgentRequest {
  clientId: string;
  client: AgentClient;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  audience: Audience;
  /** It only asks that its person confirms it is them (`confirmation.ts`), and gets no sign-in. */
  confirming: boolean;
}

/** `refused` is for the person, since the answer has nowhere safe to go. `answer` goes back to the agent. */
export type ReadRequest = { request: AgentRequest } | { refused: true } | { answer: string };

/** Where an agent gets its answer, with what it asked to have repeated. */
export function answerTo({ redirectUri, state }: Pick<AgentRequest, "redirectUri" | "state">, origin: string, answer: Record<string, string>): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries({ ...answer, ...(state === null ? {} : { state }), iss: origin })) url.searchParams.set(name, value);
  return url.toString();
}

/** Which of the two addresses the instance serves. A token for one that is off would open nothing. */
export function readRequest(params: URLSearchParams, origin: string, secret: string, on: Readonly<Record<Audience, boolean>>): ReadRequest {
  const clientId = params.get("client_id") ?? "";
  const redirectUri = params.get("redirect_uri") ?? "";
  const client = clientOf(clientId, secret);
  if (!client || !redirectAllowed(client, redirectUri)) return { refused: true };
  const state = params.get("state");
  const no = (error: string, description: string): ReadRequest => ({ answer: answerTo({ redirectUri, state }, origin, { error, error_description: description }) });
  if (params.get("response_type") !== "code") return no("unsupported_response_type", "Only response_type=code is served.");
  const codeChallenge = params.get("code_challenge") ?? "";
  if (params.get("code_challenge_method") !== "S256" || !/^[\w-]{43}$/.test(codeChallenge)) return no("invalid_request", "A code_challenge with code_challenge_method=S256 is required.");
  const resource = params.get("resource");
  // Agents from before there was a choice name nothing, and can only mean the MCP server.
  const audience = resource === null ? "mcp" : audienceOf(resource, origin);
  const served = (["mcp", "api"] as const).filter((which) => on[which]).map((which) => audienceAddress(which, origin));
  if (audience === null || !on[audience]) return no("invalid_target", `Tokens are only given for ${served.join(" or ")}.`);
  return { request: { clientId, client, redirectUri, state, codeChallenge, audience, confirming: audience === "api" && params.get("purpose") === "confirm" } };
}

interface Ticket {
  t: "agent-ticket";
  /** The person it was shown to. */
  u: string;
  e: number;
  q: Pick<AgentRequest, "clientId" | "redirectUri" | "state" | "codeChallenge" | "audience" | "confirming">;
}

const TICKET_MS = 10 * 60_000;

/** What the approval page's form carries: an agent's request exactly as it was shown, for the person it was shown to. */
export function ticketFor(request: AgentRequest, userId: string, secret: string, now: number = Date.now()): string {
  const { clientId, redirectUri, state, codeChallenge, audience, confirming } = request;
  const ticket: Ticket = { t: "agent-ticket", u: userId, e: now + TICKET_MS, q: { clientId, redirectUri, state, codeChallenge, audience, confirming } };
  return seal(ticket, secret);
}

export function requestIn(ticket: string, userId: string, secret: string, now: number = Date.now()): AgentRequest | null {
  const opened = unseal<Ticket>(ticket, secret);
  if (opened?.t !== "agent-ticket" || opened.u !== userId || opened.e <= now) return null;
  const client = clientOf(opened.q.clientId, secret);
  // One from before tickets said what they were for was for the MCP server.
  return client ? { ...opened.q, audience: opened.q.audience ?? "mcp", confirming: opened.q.confirming === true, client } : null;
}
