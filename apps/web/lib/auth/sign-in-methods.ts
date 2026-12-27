import "server-only";

import type { HeldSignInMethod, HeldSignInMethods } from "@livepeer/api-client";

import { mockSignInMethods } from "./mock-sign-in-methods";
import { peopleDirectory } from "./people";
import { authProvider } from "./session";
import type { SignInChange } from "./types";

/** How long a page waits to hear how someone signs in before it opens without it. */
const PATIENCE_MS = 3000;

/** Whether people here change how they sign in on the provider's own pages, which this app can open for them. */
export async function signInChangeable(): Promise<boolean> {
  return (await authProvider()).id === "mock" || (await peopleDirectory()) !== null;
}

/** The ways one person can sign in, asked of the provider each time and kept nowhere. Null when it can't say. */
async function held(userId: string): Promise<HeldSignInMethod[] | null> {
  if ((await authProvider()).id === "mock") return mockSignInMethods(userId);
  const directory = await peopleDirectory();
  if (!directory) return null;
  const late = new Promise<null>((resolve) => setTimeout(resolve, PATIENCE_MS, null).unref());
  // A provider that refuses or doesn't answer takes nothing else on the page with it.
  return Promise.race([directory.signInMethods(userId).catch(() => null), late]);
}

export async function signInMethodsOf(userId: string): Promise<HeldSignInMethods> {
  const methods = await held(userId);
  return { readable: methods !== null, methods: methods ?? [] };
}

/** The same for several people, by their id. Whoever the provider can't speak for is left out. */
export async function signInMethodsOfAll(userIds: readonly string[]): Promise<Record<string, HeldSignInMethod[]>> {
  const found = await Promise.all(userIds.map(async (id) => [id, await held(id)] as const));
  return Object.fromEntries(found.filter((entry): entry is readonly [string, HeldSignInMethod[]] => entry[1] !== null));
}

/** The change an address asks for (`/auth/start?change=`). Null for anything else. */
export function signInChangeIn(params: URLSearchParams): SignInChange | null {
  const kind = params.get("change");
  if (kind === "add_passkey" || kind === "change_password") return { kind };
  const id = params.get("id") ?? "";
  // The id goes into what the provider is asked to do, so it is held to the shape of one.
  return kind === "remove_passkey" && /^[\w-]{1,64}$/.test(id) ? { kind, id } : null;
}

/** What the provider said of a change it was asked to make (Keycloak's `kc_action_status`). */
export function signInChangeEnd(params: URLSearchParams): "done" | "cancelled" | "failed" {
  const said = params.get("kc_action_status");
  return said === "success" ? "done" : said === "cancelled" ? "cancelled" : "failed";
}

/** Where someone returns after a change to how they sign in, with how it ended. */
export const signInChangePath = (page: string, kind: SignInChange["kind"], end: string): string => {
  const url = new URL(page, "http://instance.invalid");
  url.searchParams.set("change", kind);
  url.searchParams.set("end", end);
  return url.pathname + url.search;
};
