import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { EditCharacter } from "@/components/character";
import { api } from "@/lib/api";
import { adultContent, charactersEnabled } from "@/lib/content";

type Props = { params: Promise<{ slug: string }> };

export const metadata: Metadata = { title: "Edit character" };

export default async function EditCharacterPage({ params }: Props) {
  if (!await charactersEnabled()) notFound();
  const client = await api();
  const character = (await client.getCharacter((await params).slug)).data;
  // Only its maker changes a character. Anyone else finds nothing here.
  if (!character?.mine) notFound();
  return <EditCharacter character={character} matureAllowed={(await adultContent(client)).shown} />;
}
