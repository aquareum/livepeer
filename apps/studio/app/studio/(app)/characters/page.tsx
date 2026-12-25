import { CharactersScreen } from "@livepeer/user-app";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { characters, instance } from "@/lib/api";
import { person, reading } from "@/lib/page";

export const metadata: Metadata = { title: "Characters" };

export default async function CharactersPage() {
  const { content } = await instance();
  if (!content.characters) notFound();
  // A guest has no characters of their own; they see the shared ones.
  const signedIn = (await person()) !== null;
  const [mine, shared] = await reading(Promise.all([signedIn ? characters("mine") : [], characters("public")]));
  const limit = content.character_limit;
  return <CharactersScreen mine={mine} publicCharacters={shared.filter((entry) => !signedIn || !entry.mine)} {...(limit !== undefined && mine.length >= limit ? { full: limit } : {})} />;
}
