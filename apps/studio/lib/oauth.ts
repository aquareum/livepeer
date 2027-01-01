import { createHash, randomBytes } from "node:crypto";

import { reach, signInReturn, type Addresses } from "./env";

/** Signing a person in with their account on the instance: OAuth 2.1 with PKCE, as any other app would. */

interface Server {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint: string;
  revocation_endpoint: string;
}

export interface Tokens {
  access: string;
  refresh: string;
  /** When the access token ends, in milliseconds. */
  expiresAt: number;
  clientId: string;
}

/** What this app remembers in the browser while its person is away at the instance. */
export interface Flow {
  state: string;
  verifier: string;
  clientId: string;
  /** The page to open once they are signed in. */
  next: string;
  /** The instance they are away at. */
  instance: string;
  /** They are signed in already, and only confirm it is them. */
  confirming?: true;
}

/** The instance said no, as opposed to not answering. `code` is OAuth's own. */
export class SignInRefused extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`The instance refused the sign-in: ${code}`);
    this.name = "SignInRefused";
    this.code = code;
  }
}

const callback = ({ app }: Addresses) => signInReturn(app);
/** What the tokens are for: the instance's API and nothing else there. */
const resource = ({ instance }: Addresses) => `${instance}/api/v1`;

async function answered<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response.status >= 500 || body === null) throw new Error(`The instance answered ${response.status}.`);
  if (!response.ok) throw new SignInRefused(body.error ?? String(response.status));
  return body;
}

/** Reads how the instance signs people in. It has to name itself, so that nothing else can answer for it. */
async function server(at: Addresses): Promise<Server> {
  const found = await answered<Server>(await reach(at, "/.well-known/oauth-authorization-server", { cache: "no-store" }));
  if (found.issuer !== at.instance) throw new Error(`${at.instance} says it is ${found.issuer}. Set LIVEPEER_URL to that address.`);
  if (!URL.canParse(found.authorization_endpoint) || new URL(found.authorization_endpoint).origin !== at.instance) throw new Error(`${at.instance} sends people to sign in somewhere else.`);
  return found;
}

/** One of the addresses it named, which are all its own. */
const ask = (at: Addresses, endpoint: string, init: RequestInit) => reach(at, new URL(endpoint).pathname, { method: "POST", cache: "no-store", ...init });

/** How long an id is used for. An instance whose own secret has changed no longer knows the one it gave. */
const REGISTERED_FOR_MS = 3_600_000;
const MOST_REGISTERED = 500;
interface Registered {
  id: string;
  /** Whether the instance's owner has let this app in. Undefined from an instance too old to say. */
  trusted: boolean | undefined;
}
/** This app's id on each instance, for each address people open it at. It is kept, so that signing in again replaces the last time. */
const registrations = new Map<string, { given: Promise<Registered>; until: number }>();

function register(at: Addresses, { registration_endpoint }: Server): Promise<Registered> {
  const redirect = callback(at);
  const key = `${at.instance} ${redirect}`;
  const known = registrations.get(key);
  if (known && known.until > Date.now()) return known.given;
  const given = ask(at, registration_endpoint, { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "Studio", redirect_uris: [redirect] }) })
    .then((response) => answered<{ client_id: string; trusted?: boolean }>(response))
    .then(({ client_id, trusted }) => {
      // An owner may be letting it in right now, so a no is asked again.
      if (trusted === false) registrations.delete(key);
      return { id: client_id, trusted };
    })
    .catch((cause: unknown) => {
      registrations.delete(key);
      throw cause;
    });
  registrations.delete(key);
  registrations.set(key, { given, until: Date.now() + REGISTERED_FOR_MS });
  const [oldest] = registrations.keys();
  if (registrations.size > MOST_REGISTERED && oldest) registrations.delete(oldest);
  return given;
}

/** Whether the instance's owner has let this app in. Undefined when it is too old to say. */
export const introduced = async (at: Addresses): Promise<boolean | undefined> => (await register(at, await server(at))).trusted;

/** What someone chose before they were sent to sign in. */
export interface Chosen {
  /** The button they pressed, so they aren't asked again. */
  method?: string | undefined;
  /** The token of the invitation they came with. */
  invitation?: string | undefined;
  /** They are signed in already, and are asked to confirm it is them before a key is made. */
  confirming?: boolean;
}

/** The instance's page to send someone to, and what to remember until they are back. */
export async function begin(at: Addresses, next: string, { method, invitation, confirming = false }: Chosen = {}): Promise<{ url: string; flow: Flow }> {
  const known = await server(at);
  const flow: Flow = { state: randomBytes(16).toString("base64url"), verifier: randomBytes(32).toString("base64url"), clientId: (await register(at, known)).id, next, instance: at.instance, ...(confirming ? { confirming: true as const } : {}) };
  const url = new URL(known.authorization_endpoint);
  const asked = { response_type: "code", client_id: flow.clientId, redirect_uri: callback(at), state: flow.state, code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"), code_challenge_method: "S256", resource: resource(at), ...(method ? { login_method: method } : {}), ...(invitation ? { invitation } : {}), ...(confirming ? { purpose: "confirm" } : {}) };
  for (const [name, value] of Object.entries(asked)) url.searchParams.set(name, value);
  return { url: url.toString(), flow };
}

async function tokensFor(at: Addresses, fields: Record<string, string>, clientId: string): Promise<Tokens> {
  const { token_endpoint } = await server(at);
  const given = await answered<{ access_token: string; refresh_token: string; expires_in: number }>(
    await ask(at, token_endpoint, { body: new URLSearchParams({ ...fields, client_id: clientId, resource: resource(at) }) }),
  );
  return { access: given.access_token, refresh: given.refresh_token, expiresAt: Date.now() + given.expires_in * 1000, clientId };
}

/** The code someone brought back, once the answer is known to be to what was asked. */
export function codeIn(at: Addresses, answer: URLSearchParams, flow: Flow): string {
  if (answer.get("state") !== flow.state || answer.get("iss") !== at.instance) throw new SignInRefused("invalid_state");
  const code = answer.get("code");
  if (!code) throw new SignInRefused(answer.get("error") ?? "invalid_request");
  return code;
}

/** Someone is back from the instance. Trades what they brought for tokens. */
export async function finish(at: Addresses, answer: URLSearchParams, flow: Flow): Promise<Tokens> {
  return tokensFor(at, { grant_type: "authorization_code", code: codeIn(at, answer, flow), code_verifier: flow.verifier, redirect_uri: callback(at) }, flow.clientId);
}

export const renew = (at: Addresses, tokens: Tokens): Promise<Tokens> => tokensFor(at, { grant_type: "refresh_token", refresh_token: tokens.refresh }, tokens.clientId);

/** Signs the person out, here and on the instance: it is one sign-in. */
export async function end(at: Addresses, tokens: Tokens): Promise<void> {
  const { revocation_endpoint } = await server(at);
  await ask(at, revocation_endpoint, { body: new URLSearchParams({ token: tokens.refresh }) });
}
