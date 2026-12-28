import { cookies } from "next/headers";
import { cache } from "react";

import { appSecret, ownAddress, type Addresses } from "../env";
import { GATEWAYS_COOKIE, keptIn, sealedKept, signInCookieAt, type Kept } from "./kept";
import { lookAt, type Looked } from "./look";
import { gatewaysOptions } from "../session";

/** The gateways this browser has used, or null when it has used none. */
export const keptGateways = cache(async (): Promise<Kept | null> => keptIn((await cookies()).get(GATEWAYS_COOKIE)?.value, appSecret()));

/** Only where a cookie can be set: an action or a route. */
export async function keepGateways(kept: Kept | null): Promise<void> {
  const jar = await cookies();
  if (kept) jar.set(GATEWAYS_COOKIE, sealedKept(kept, appSecret()), gatewaysOptions({ app: ownAddress() }));
  else jar.delete(GATEWAYS_COOKIE);
}

export const gatewayAt = (url: string): Addresses => ({ instance: url, app: ownAddress(), inside: null, chosen: true });

/** Looks asked for at the same moment are one look, so nobody can use this server to press on another. */
const SAME_MS = 2_000;
const looks = new Map<string, Promise<Looked>>();

export function look(url: string): Promise<Looked> {
  const known = looks.get(url);
  if (known) return known;
  const answer = lookAt(gatewayAt(url));
  looks.set(url, answer);
  setTimeout(() => looks.delete(url), SAME_MS).unref();
  return answer;
}

/** Which of the gateways this browser knows someone is signed in to. */
export async function signedInAt(urls: readonly string[]): Promise<ReadonlySet<string>> {
  const jar = await cookies();
  return new Set(urls.filter((url) => jar.has(signInCookieAt(url))));
}
