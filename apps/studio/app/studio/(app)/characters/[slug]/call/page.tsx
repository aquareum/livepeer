import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CharacterCallView } from "@/components/character";
import { character, instance } from "@/lib/api";
import { reading } from "@/lib/page";

export const metadata: Metadata = { title: "Call" };

export default async function CallPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ mode?: string }> }) {
  if (!(await instance()).content.characters) notFound();
  const [{ slug }, { mode }] = await Promise.all([params, searchParams]);
  const found = await reading(character(slug));
  if (!found?.calls) notFound();
  return <CharacterCallView character={found} mode={mode === "video" ? "video" : "voice"} />;
}
