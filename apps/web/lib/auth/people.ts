import "server-only";

import { keycloakDirectory, type PeopleDirectory } from "@livepeer/api-client";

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
