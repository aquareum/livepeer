import type { Me } from "@livepeer/api-client/types";
import { composerDefaults, type ComposerDefaults, type MemoryChoices } from "@livepeer/user-app";
import { redirect } from "next/navigation";

import { addresses } from "./addresses";
import { accessToken, instance, me, preferences, signedOut } from "./api";

/** What pages read before they are drawn. */

/** A page's reads. If the instance no longer knows the person, they are told, and are a guest from then on. */
export async function reading<T>(work: Promise<T>): Promise<T> {
  const done = await work.then((value) => ({ value }), (cause: unknown) => ({ cause }));
  if ("value" in done) return done.value;
  if (signedOut(done.cause)) redirect("/studio/ended");
  throw done.cause;
}

/** Whoever is signed in, or null for a guest. */
export const person = async (): Promise<Me | null> => ((await accessToken()) ? reading(me()) : null);

/**
 * Whose conversations on this device a page belongs with: the person, in the account they're working in. Two people on
 * one browser, or one person in two accounts, never see each other's.
 */
export async function deviceAccountOf({ id, account }: Me): Promise<string> {
  const { instance: gateway, chosen } = await addresses();
  // A gateway somebody chose says who a person is, so it is only ever believed about its own people.
  return `${chosen ? `${gateway} ` : ""}${id}:${account.kind === "workspace" && account.id !== id ? account.id : "personal"}`;
}

export interface Choices {
  /** The shape and length the composer starts at, and what Enter does. */
  defaults: ComposerDefaults;
  /** Whether this device remembers across conversations, and writes new memories. */
  memory: MemoryChoices;
  /** Whether they are shown what is for adults only. */
  adult: boolean;
}

/** What someone set. A guest has set nothing, and settings that can't be read must not keep a page from opening. */
export async function choices(): Promise<Choices> {
  const set = (await accessToken()) ? await preferences().catch(() => null) : null;
  const memory = set?.memory ?? false;
  return {
    defaults: composerDefaults(set),
    memory: { use: memory, make: memory && (set?.makeMemories ?? false) },
    adult: (await instance()).content.adult_content && set !== null && set.ageConfirmed && set.adultContent,
  };
}

/** Settings that couldn't be read, as null: their page then says so, instead of showing controls that might be wrong. */
export async function orUnread<T>(work: Promise<T>): Promise<T | null> {
  const done = await work.then((value) => ({ value }), (cause: unknown) => ({ cause }));
  if ("value" in done) return done.value;
  if (signedOut(done.cause)) redirect("/studio/ended");
  return null;
}
