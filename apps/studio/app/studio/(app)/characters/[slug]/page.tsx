import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CharacterDetail } from "@/components/character";
import { character, instance } from "@/lib/api";
import { person, reading } from "@/lib/page";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!(await instance()).content.characters) return {};
  return { title: (await reading(character((await params).slug)))?.name ?? "Character" };
}

export default async function CharacterPage({ params }: Props) {
  const { name, content } = await instance();
  if (!content.characters) notFound();
  const found = await reading(character((await params).slug));
  if (!found) notFound();
  return <CharacterDetail character={found} signedIn={(await person()) !== null} instanceName={name} />;
}
