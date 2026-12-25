import { createHash, randomBytes } from "node:crypto";

import { APP_NAME, appUrl, instanceUrl } from "./env";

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

const callback = () => `${appUrl()}/callback`;
/** What the tokens are for: the instance's API and nothing else there. */
const resource = () => `${instanceUrl()}/api/v1`;

async function answered<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response.status >= 500 || body === null) throw new Error(`The instance answered ${response.status}.`);
  if (!response.ok) throw new SignInRefused(body.error ?? String(response.status));
  return body;
}

/** Reads how the instance signs people in. It has to name itself, so that nothing else can answer for it. */
async function server(): Promise<Server> {
  const found = await answered<Server>(await fetch(`${instanceUrl()}/.well-known/oauth-authorization-server`, { cache: "no-store" }));
  if (found.issuer !== instanceUrl()) throw new Error(`${instanceUrl()} says it is ${found.issuer}. Set LIVEPEER_URL to that address.`);
  return found;
}

let registration: Promise<string> | null = null;

/** This app's id on the instance. One for as long as the server runs, so that signing in again replaces the last time. */
function clientId(at: Server): Promise<string> {
  registration ??= fetch(at.registration_endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: APP_NAME, redirect_uris: [callback()] }), cache: "no-store" })
    .then((response) => answered<{ client_id: string }>(response))
    .then(({ client_id }) => client_id)
    .catch((cause: unknown) => {
      registration = null;
      throw cause;
    });
  return registration;
}

/** The instance's page to send someone to, and what to remember until they are back. */
export async function begin(): Promise<{ url: string; flow: Flow }> {
  const at = await server();
  const flow: Flow = { state: randomBytes(16).toString("base64url"), verifier: randomBytes(32).toString("base64url"), clientId: await clientId(at) };
  const url = new URL(at.authorization_endpoint);
  const asked = { response_type: "code", client_id: flow.clientId, redirect_uri: callback(), state: flow.state, code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"), code_challenge_method: "S256", resource: resource() };
  for (const [name, value] of Object.entries(asked)) url.searchParams.set(name, value);
  return { url: url.toString(), flow };
}

async function tokensFor(fields: Record<string, string>, clientId: string): Promise<Tokens> {
  const { token_endpoint } = await server();
  const given = await answered<{ access_token: string; refresh_token: string; expires_in: number }>(
    await fetch(token_endpoint, { method: "POST", body: new URLSearchParams({ ...fields, client_id: clientId, resource: resource() }), cache: "no-store" }),
  );
  return { access: given.access_token, refresh: given.refresh_token, expiresAt: Date.now() + given.expires_in * 1000, clientId };
}

/** Someone is back from the instance. Trades what they brought for tokens. */
export async function finish(answer: URLSearchParams, flow: Flow): Promise<Tokens> {
  if (answer.get("state") !== flow.state || answer.get("iss") !== instanceUrl()) throw new SignInRefused("invalid_state");
  const code = answer.get("code");
  if (!code) throw new SignInRefused(answer.get("error") ?? "invalid_request");
  return tokensFor({ grant_type: "authorization_code", code, code_verifier: flow.verifier, redirect_uri: callback() }, flow.clientId);
}

export const renew = (tokens: Tokens): Promise<Tokens> => tokensFor({ grant_type: "refresh_token", refresh_token: tokens.refresh }, tokens.clientId);

/** Disconnects this app from the person's account. */
export async function end(tokens: Tokens): Promise<void> {
  const { revocation_endpoint } = await server();
  await fetch(revocation_endpoint, { method: "POST", body: new URLSearchParams({ token: tokens.refresh }), cache: "no-store" });
}
