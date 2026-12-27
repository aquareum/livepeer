import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CharacterDetail } from "@/components/character";
import { character, instance, mediums } from "@/lib/api";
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
  // Create opens on Video's first mode, which has to take a picture for someone's portrait to start a shot.
  const castable = (await reading(mediums())).some(({ kind, modes }) => kind === "video" && modes[0]?.inputs.some(({ role }) => role === "first_frame"));
  return <CharacterDetail character={found} castable={castable} signedIn={(await person()) !== null} instanceName={name} />;
}
