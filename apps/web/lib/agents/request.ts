import "server-only";

import { seal, unseal } from "../auth/seal";
import { clientOf, redirectAllowed, type AgentClient } from "./clients";

/** The MCP server's address, which is what an agent's token is for. */
export const mcpAddress = (origin: string): string => `${origin}/api/mcp`;

/** Whether an agent asked for a token for this server. One that names nothing can only mean this one. */
export function isForThisServer(resource: string | null, origin: string): boolean {
  if (resource === null) return true;
  try {
    const asked = new URL(resource);
    const own = new URL(mcpAddress(origin));
    return asked.origin === own.origin && asked.pathname.replace(/\/$/, "") === own.pathname && !asked.search && !asked.hash;
  } catch {
    return false;
  }
}

/** An agent's request to be let in, once it has been checked. */
export interface AgentRequest {
  clientId: string;
  client: AgentClient;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
}

/** `refused` is for the person, since the answer has nowhere safe to go. `answer` goes back to the agent. */
export type ReadRequest = { request: AgentRequest } | { refused: true } | { answer: string };

/** Where an agent gets its answer, with what it asked to have repeated. */
export function answerTo({ redirectUri, state }: Pick<AgentRequest, "redirectUri" | "state">, origin: string, answer: Record<string, string>): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries({ ...answer, ...(state === null ? {} : { state }), iss: origin })) url.searchParams.set(name, value);
  return url.toString();
}

export function readRequest(params: URLSearchParams, origin: string, secret: string): ReadRequest {
  const clientId = params.get("client_id") ?? "";
  const redirectUri = params.get("redirect_uri") ?? "";
  const client = clientOf(clientId, secret);
  if (!client || !redirectAllowed(client, redirectUri)) return { refused: true };
  const state = params.get("state");
  const no = (error: string, description: string): ReadRequest => ({ answer: answerTo({ redirectUri, state }, origin, { error, error_description: description }) });
  if (params.get("response_type") !== "code") return no("unsupported_response_type", "Only response_type=code is served.");
  const codeChallenge = params.get("code_challenge") ?? "";
  if (params.get("code_challenge_method") !== "S256" || !/^[\w-]{43}$/.test(codeChallenge)) return no("invalid_request", "A code_challenge with code_challenge_method=S256 is required.");
  if (!isForThisServer(params.get("resource"), origin)) return no("invalid_target", `Tokens are only given for ${mcpAddress(origin)}.`);
  return { request: { clientId, client, redirectUri, state, codeChallenge } };
}

interface Ticket {
  t: "agent-ticket";
  /** The person it was shown to. */
  u: string;
  e: number;
  q: Pick<AgentRequest, "clientId" | "redirectUri" | "state" | "codeChallenge">;
}

const TICKET_MS = 10 * 60_000;

/** What the approval page's form carries: the request exactly as it was shown, for the person it was shown to. */
export function ticketFor(request: AgentRequest, userId: string, secret: string, now: number = Date.now()): string {
  const { clientId, redirectUri, state, codeChallenge } = request;
  const ticket: Ticket = { t: "agent-ticket", u: userId, e: now + TICKET_MS, q: { clientId, redirectUri, state, codeChallenge } };
  return seal(ticket, secret);
}

export function requestIn(ticket: string, userId: string, secret: string, now: number = Date.now()): AgentRequest | null {
  const opened = unseal<Ticket>(ticket, secret);
  if (opened?.t !== "agent-ticket" || opened.u !== userId || opened.e <= now) return null;
  const client = clientOf(opened.q.clientId, secret);
  return client ? { ...opened.q, client } : null;
}
