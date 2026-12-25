import { isMedium } from "@livepeer/user-app";
import { MEDIUMS, MEDIUM_ORDER, modeKey, studioModes } from "@livepeer/user-app/studio-mediums";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Studio } from "@/components/studio";
import { instance, mediums, models, offerings } from "@/lib/api";
import { choices, person, reading } from "@/lib/page";

export const metadata: Metadata = { title: "Create" };

export default async function CreatePage({ params, searchParams }: { params: Promise<{ medium: string }>; searchParams: Promise<{ prompt?: string }> }) {
  const [{ medium }, { prompt }] = await Promise.all([params, searchParams]);
  if (!isMedium(medium)) notFound();
  const [offered, shown, named, who, { defaults }, { content, name }] = await reading(Promise.all([offerings("create"), mediums(), models(), person(), choices(), instance()]));
  // The instance says what it offers. What it leaves out of what Studio knows, it has taken out.
  const kept = new Set(shown.flatMap(({ kind, modes }) => modes.map(({ value }) => `${kind}:${value}`)));
  const withdrawn = MEDIUM_ORDER.flatMap((entry) => MEDIUMS[entry].modes.map((mode) => modeKey(entry, mode))).filter((key) => !kept.has(key));
  // A medium with every mode taken out isn't offered: open the first one that is.
  if (studioModes(medium, withdrawn).length === 0) {
    const next = MEDIUM_ORDER.find((entry) => studioModes(entry, withdrawn).length > 0);
    if (!next) notFound();
    redirect(`/studio/create/${next}${prompt ? `?prompt=${encodeURIComponent(prompt)}` : ""}`);
  }
  return <Studio medium={medium} offerings={offered} withdrawn={withdrawn} models={named} initialPrompt={prompt ?? ""} signedIn={who !== null} instanceName={name} defaults={defaults} characters={content.characters} />;
}
