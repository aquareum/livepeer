import "server-only";

import { DirectoryRefused, keycloakDirectory, keycloakRealm, type PeopleDirectory } from "@livepeer/api-client";
import type { SignInConsole } from "@livepeer/operator-console";

import { env } from "../env";
import { instance } from "../instance";

let kept: { key: string; directory: PeopleDirectory | null } | null = null;

/**
 * Where the console reads people's names and emails: the identity provider people sign in with, when it is
 * one this app can ask (Keycloak, through the sign-in client). Null otherwise. Nothing is copied here.
 */
export async function peopleDirectory(): Promise<PeopleDirectory | null> {
  const { auth } = await instance();
  if (auth?.provider !== "oidc" || !auth.oidc) return null;
  const secret = env("OIDC_CLIENT_SECRET");
  const key = JSON.stringify([auth.oidc.issuer, auth.oidc.clientId, secret]);
  // Kept between requests, so its token is asked for once and not on every page.
  if (kept?.key !== key) kept = { key, directory: keycloakDirectory({ issuer: auth.oidc.issuer, clientId: auth.oidc.clientId, clientSecret: secret }) };
  return kept.directory;
}

/** Keycloak's own console for the realm people sign in to, where an owner changes what this instance may read. Null when sign-in isn't Keycloak. */
export async function signInConsole(): Promise<SignInConsole | null> {
  const { auth } = await instance();
  const where = auth?.provider === "oidc" && auth.oidc ? keycloakRealm(auth.oidc.issuer) : null;
  return where && auth?.oidc ? { realm: where.realm, clientId: auth.oidc.clientId, url: `${where.base}/admin/master/console/#/${encodeURIComponent(where.realm)}/clients` } : null;
}

/** Whether people's names can be read from sign-in right now. Null where they aren't read from there. */
export async function peopleReadable(): Promise<"yes" | DirectoryRefused["reason"] | null> {
  const directory = await peopleDirectory();
  if (!directory) return null;
  try {
    await directory.list({ max: 1 });
    return "yes";
  } catch (cause) {
    if (cause instanceof DirectoryRefused) return cause.reason;
    throw cause;
  }
}
