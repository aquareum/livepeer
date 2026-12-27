import { CharactersScreen } from "@livepeer/user-app";
import type { Metadata } from "next";

import { characters, instance } from "@/lib/api";
import { person, reading } from "@/lib/page";

/** Seconds the browser may open this page again from the copy it has (`components/page-copies.ts`). */
export const unstable_dynamicStaleTime = 300;

export const metadata: Metadata = { title: "Characters" };

export default async function CharactersPage() {
  const { content } = await instance();
  // A guest has no characters of their own; they see the shared ones.
  const signedIn = (await person()) !== null;
  const [mine, shared] = await reading(Promise.all([signedIn ? characters("mine") : [], characters("public")]));
  const limit = content.character_limit;
  return <CharactersScreen mine={mine} publicCharacters={shared.filter((entry) => !signedIn || !entry.mine)} {...(limit !== undefined && mine.length >= limit ? { full: limit } : {})} />;
}
