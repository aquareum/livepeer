import "server-only";

import { keycloakDirectory, type PeopleDirectory } from "@livepeer/api-client";

import { env } from "../env";
import { instance } from "../instance";

/**
 * Where the console reads people's names and emails: the identity provider people sign in with, when it is
 * one this app can ask (Keycloak, through the sign-in client). Null otherwise. Nothing is copied here.
 */
export async function peopleDirectory(): Promise<PeopleDirectory | null> {
  const { auth } = await instance();
  if (auth?.provider !== "oidc" || !auth.oidc) return null;
  return keycloakDirectory({ issuer: auth.oidc.issuer, clientId: auth.oidc.clientId, clientSecret: env("OIDC_CLIENT_SECRET") });
}
