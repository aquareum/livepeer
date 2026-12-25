import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { NewCharacter } from "@/components/character";
import { instance } from "@/lib/api";
import { choices } from "@/lib/page";

export const metadata: Metadata = { title: "New character" };

export default async function NewCharacterPage() {
  if (!(await instance()).content.characters) notFound();
  return <NewCharacter matureAllowed={(await choices()).adult} />;
}
