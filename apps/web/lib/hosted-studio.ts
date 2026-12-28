import "server-only";

import { operatorCan, type TrustedApp } from "@livepeer/api-client";

import { trustedApps } from "./agents/trusted";
import { mayChange } from "./auth/fresh";
import type { Session } from "./auth/types";
import { env } from "./env";
import { operatorRoleOf } from "./operator/client";
import { studioCallback } from "./studio-app";

/**
 * The Studio at an address of its own that opens any instance (`docs/any-gateway.md`). It is the one app an owner can let
 * in by pressing Allow, and only at this address. Null where none is named.
 */
export interface HostedStudio {
  name: string;
  origin: string;
  /** Where it takes people back to, which is what is let in. */
  redirectUri: string;
}

export const ALLOW_STUDIO_PATH = "/connect/studio";

export function hostedStudio(): HostedStudio | null {
  const url = env("HOSTED_STUDIO_URL");
  if (!url) return null;
  const { origin } = new URL(url);
  return { name: "Livepeer Studio", origin, redirectUri: studioCallback(origin) };
}

/** Whether an owner has let it in already. */
export const studioAllowed = async (studio: HostedStudio): Promise<TrustedApp | null> => trustedApps().at(studio.redirectUri);

/** What someone signed in may do about it: let it in, sign in again first, or nothing. */
export async function mayAllowStudio(session: Session): Promise<"yes" | "sign-in-again" | "no"> {
  const role = await operatorRoleOf(session);
  if (!role || !operatorCan(role, "manage_keys")) return "no";
  return mayChange(session) ? "yes" : "sign-in-again";
}
