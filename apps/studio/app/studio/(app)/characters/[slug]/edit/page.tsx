import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { EditCharacter } from "@/components/character";
import { character, instance } from "@/lib/api";
import { choices, reading } from "@/lib/page";

export const metadata: Metadata = { title: "Edit character" };

export default async function EditCharacterPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!(await instance()).content.characters) notFound();
  const found = await reading(character((await params).slug));
  // Only its maker changes a character. Anyone else finds nothing here.
  if (!found?.mine) notFound();
  return <EditCharacter character={found} matureAllowed={(await choices()).adult} />;
}
