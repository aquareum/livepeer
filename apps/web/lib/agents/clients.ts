import "server-only";

import { seal, unseal } from "../auth/seal";

/**
 * How an agent introduces itself before anyone signs in (OAuth dynamic client registration, RFC 7591). Anyone may
 * register, so nothing is stored: the id an agent is given is its registration, sealed with the instance's
 * secret. Registering proves nothing about who is asking, which is why the approval page says where the answer goes.
 */
export interface AgentClient {
  name: string;
  redirectUris: string[];
}

interface Sealed {
  t: "agent-client";
  n: string;
  r: string[];
}

export const CLIENT_ID_PREFIX = "aqa_";
/** An id travels in the address of the approval page and through sign-in, so it has to stay short enough for a cookie. */
const MAX_REDIRECTS_LENGTH = 900;
const MAX_NAME = 60;

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
export const onThisComputer = (url: URL): boolean => LOOPBACK.has(url.hostname);
/** Editors that take the answer at an address of their own. Any other scheme could be claimed by any program. */
const EDITORS: Readonly<Record<string, string>> = { "cursor:": "Grok Build", "vscode:": "VS Code", "vscode-insiders:": "VS Code Insiders", "windsurf:": "Windsurf" };

export class RegistrationRefused extends Error {
  readonly code: "invalid_redirect_uri" | "invalid_client_metadata";
  constructor(code: RegistrationRefused["code"], message: string) {
    super(message);
    this.name = "RegistrationRefused";
    this.code = code;
  }
}

/** `own` is the return address of the instance's own Studio, which is wherever the instance is, on a home network too. */
function parsed(uri: string, own: string | null = null): URL | null {
  try {
    const url = new URL(uri);
    if (url.hash || url.username || url.password) return null;
    const allowed = uri === own || url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname)) || url.protocol in EDITORS;
    return allowed ? url : null;
  } catch {
    return null;
  }
}

/** Where an answer sent to an address ends up, in words for the person approving it. */
export function destination(redirectUri: string): { kind: "computer" | "editor" | "site"; name: string } {
  const url = new URL(redirectUri);
  if (url.protocol in EDITORS) return { kind: "editor", name: EDITORS[url.protocol] as string };
  return LOOPBACK.has(url.hostname) ? { kind: "computer", name: "this computer" } : { kind: "site", name: url.host };
}

export function registerClient(input: unknown, secret: string, own: string | null = null): { clientId: string; client: AgentClient } {
  const { client_name: name, redirect_uris: uris } = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  if (!Array.isArray(uris) || uris.length === 0 || uris.some((uri) => typeof uri !== "string" || !parsed(uri, own))) {
    throw new RegistrationRefused("invalid_redirect_uri", "redirect_uris needs at least one address, each https, or http on this computer.");
  }
  if (JSON.stringify(uris).length > MAX_REDIRECTS_LENGTH) throw new RegistrationRefused("invalid_client_metadata", "Too many redirect_uris, or ones that are too long.");
  // Control and formatting characters could make a name read as something it isn't. Claude Code ends its own with
  // what it lists this instance as, "Claude Code (livepeer)", which says nothing here.
  const shown = typeof name === "string" ? name.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/\s*\([^()]*\)\s*$/, "").trim().slice(0, MAX_NAME) : "";
  const client: AgentClient = { name: shown || "An agent", redirectUris: uris as string[] };
  const sealed: Sealed = { t: "agent-client", n: client.name, r: client.redirectUris };
  return { clientId: `${CLIENT_ID_PREFIX}${seal(sealed, secret)}`, client };
}

/** Who a client id was given to. Null for one this instance didn't give, or gave under another secret. */
export function clientOf(clientId: string, secret: string): AgentClient | null {
  if (!clientId.startsWith(CLIENT_ID_PREFIX)) return null;
  const sealed = unseal<Sealed>(clientId.slice(CLIENT_ID_PREFIX.length), secret);
  return sealed?.t === "agent-client" ? { name: sealed.n, redirectUris: sealed.r } : null;
}

/**
 * Whether an agent may have its answer sent to an address: one it registered, character for character. On the
 * person's own computer the port may differ, since a program takes whichever is free (RFC 8252, 7.3).
 */
export function redirectAllowed(client: AgentClient, redirectUri: string): boolean {
  if (client.redirectUris.includes(redirectUri)) return true;
  const asked = parsed(redirectUri);
  if (asked?.protocol !== "http:") return false;
  return client.redirectUris.some((registered) => {
    const url = parsed(registered);
    return url?.protocol === "http:" && url.hostname === asked.hostname && url.pathname === asked.pathname && url.search === asked.search;
  });
}
