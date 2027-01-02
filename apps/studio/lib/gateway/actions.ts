"use server";

import type { InstanceDescription, Me, SignInMethodName } from "@livepeer/api-client/types";
import { cookies } from "next/headers";

import { anyGateway, ownAddress, reach, runsLocally, startingGateway } from "../env";
import { begin, end } from "../oauth";
import { returnTo } from "../paths";
import { showsCredits } from "../shows-credits";
import { FLOW_COOKIE, flowOptions, sealedFlow, sessionCookie, tokensAt } from "../session";
import { gatewayAt, keepGateways, keptGateways, look } from "./browser";
import { nameless, using, without, type KeptGateway } from "./kept";
import { listedIn, type Listed } from "./listed";
import { described, type FoundGateway } from "./look";
import { readTyped } from "./typed";

/** What someone can do about gateways (`docs/any-gateway.md`). None of it exists in a Studio that has one instance. */

function onlyForAny(): void {
  if (!anyGateway()) throw new Error("This Studio has one gateway.");
}
const local = () => runsLocally(ownAddress());

export type Found =
  | { found: FoundGateway; invitation: string | null }
  /** On their own computer or network: opened in its own Studio. */
  | { here: string }
  | { problem: "none" | "old" };

/** Asks what is at an address someone typed. */
export async function findGatewayAction(typed: string): Promise<Found> {
  onlyForAny();
  const read = readTyped(String(typed), { local: local() });
  if (read.kind === "nothing") return { problem: "none" };
  if (read.kind === "here") return { here: read.url };
  const looked = await look(read.url);
  return "found" in looked ? { found: looked.found, invitation: read.invitation } : looked;
}

export type Offered = FoundGateway & Pick<Listed, "price" | "recommended" | "terms" | "privacy">;

/** The gateways open to anyone that are answering now, the recommended ones first. */
export async function listGatewaysAction(): Promise<Offered[]> {
  onlyForAny();
  const answers = await Promise.all(
    listedIn(process.env.GATEWAYS).map(async ({ url, ...listing }) => {
      const looked = await look(url);
      return "found" in looked && looked.found.allowed ? [{ ...looked.found, ...listing }] : [];
    }),
  );
  return answers.flat().sort((a, b) => Number(b.recommended) - Number(a.recommended));
}

export interface SignInAt {
  gateway: string;
  method?: SignInMethodName;
  invitation?: string;
  /** The page here to come back to. */
  next: string;
}

/** Begins a sign-in at a gateway, and answers with the page there to open. Null when it isn't answering. */
export async function signInAtAction({ gateway, method, invitation, next }: SignInAt): Promise<string | null> {
  onlyForAny();
  const read = readTyped(String(gateway), { local: local() });
  if (read.kind !== "gateway") return null;
  const at = gatewayAt(read.url);
  try {
    const { url, flow } = await begin(at, returnTo(next), { method, invitation });
    (await cookies()).set(FLOW_COOKIE, sealedFlow(flow), flowOptions(at));
    return url;
  } catch (cause) {
    console.error("[sign-in]", cause);
    return null;
  }
}

export type Peeked = { problem: true } | { gateway: KeptGateway; credits: number | null; ownerPays: boolean; inCredits: boolean; creditsPerUsd: number };

/** Asks a gateway this browser knows whether it is there, and what someone signed in to it has left, before anything changes. */
export async function peekGatewayAction(url: string): Promise<Peeked> {
  onlyForAny();
  if (!(await keptGateways())?.used.some((one) => one.url === url)) return { problem: true };
  const at = gatewayAt(url);
  const tokens = tokensAt(at, await cookies());
  const read = async <T>(path: string, init: RequestInit = {}): Promise<T | null> => {
    const answer = await reach(at, path, init).catch(() => null);
    return answer?.ok ? ((await answer.json().catch(() => null)) as T | null) : null;
  };
  const [about, person] = await Promise.all([read<InstanceDescription>("/api/v1/instance"), tokens ? read<Me>("/api/v1/me", { headers: { Authorization: `Bearer ${tokens.access}` } }) : null]);
  const gateway = described(at, about);
  if (!about || !gateway) return { problem: true };
  return { gateway, credits: typeof person?.balance?.credits === "number" ? person.balance.credits : null, ownerPays: about.payments_mode === "owner", inCredits: showsCredits(about.amounts_in, about.payments_mode) && person?.account?.paid_by !== "instance", creditsPerUsd: Number(about.credits_per_usd) || 100 };
}

/** Uses another of the gateways this browser knows, once it has answered. */
export async function switchGatewayAction(url: string): Promise<{ switched: boolean }> {
  onlyForAny();
  const kept = await keptGateways();
  if (!kept?.used.some((one) => one.url === url)) return { switched: false };
  const looked = await look(url);
  if (!("found" in looked)) return { switched: false };
  // It is one of those kept already, so none has to make room.
  await keepGateways(using(kept, looked.found));
  return { switched: true };
}

/** Forgets a gateway, and signs out of it. */
export async function forgetGatewayAction(url: string): Promise<void> {
  onlyForAny();
  const kept = await keptGateways();
  if (!kept?.used.some((one) => one.url === url)) return;
  const at = gatewayAt(url);
  const jar = await cookies();
  const tokens = tokensAt(at, jar);
  if (tokens) await end(at, tokens).catch((cause: unknown) => console.error("[sign-out]", cause));
  jar.delete(sessionCookie(at));
  await keepGateways(without(kept, url));
}

/** Whether the gateway in use answers again, asked while it doesn't. */
export async function gatewayAnswersAction(): Promise<boolean> {
  onlyForAny();
  const current = (await keptGateways())?.current ?? startingGateway();
  return current !== null && "found" in (await look(current));
}

/** The gateway in use, when a page failed because it isn't answering. Null when it answers, or Studio has the one. */
export async function gatewayGoneAction(): Promise<KeptGateway | null> {
  if (!anyGateway()) return null;
  const kept = await keptGateways();
  const url = kept?.current ?? startingGateway();
  if (url === null || "found" in (await look(url))) return null;
  return kept?.used.find((one) => one.url === url) ?? nameless(url);
}
