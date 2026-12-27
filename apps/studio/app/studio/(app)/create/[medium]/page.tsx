import { isMedium } from "@livepeer/user-app";
import { MEDIUMS, MEDIUM_ORDER, modeKey, studioModes } from "@livepeer/user-app/studio-mediums";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Create } from "@/components/create";
import type { LiveReads } from "@/components/live";
import { character, destinations, instance, looks, mediums, models, offerings } from "@/lib/api";
import { choices, person, reading } from "@/lib/page";

/** Seconds the browser may open this page again from the copy it has (`components/page-copies.ts`). */
export const unstable_dynamicStaleTime = 300;

export const metadata: Metadata = { title: "Create" };

/** What Live opens with. Saved looks and destinations belong to an account; a guest starts with none. */
async function readLive(): Promise<LiveReads> {
  const who = await person();
  const [offered, saved, places] = await Promise.all([offerings("live"), who ? looks() : [], who ? destinations() : []]);
  return { offerings: offered, looks: saved, destinations: places };
}

/** Every tab of Create, whichever is asked for: they share what is read here, so going from one to another reads nothing. */
export default async function CreatePage({ params, searchParams }: { params: Promise<{ medium: string }>; searchParams: Promise<{ prompt?: string; cast?: string }> }) {
  const [{ medium }, { prompt, cast }] = await Promise.all([params, searchParams]);
  if (medium !== "live" && !isMedium(medium)) notFound();
  // Only Live waits for this. The other tabs hand it to the browser to finish.
  const live = readLive();
  live.catch(() => undefined);
  const [offered, shown, named, who, { defaults }, { name, content }] = await reading(Promise.all([offerings("create"), mediums(), models(), person(), choices(), instance()]));
  // The instance says what it offers. What it leaves out of what Studio knows, it has taken out.
  const kept = new Set(shown.flatMap(({ kind, modes }) => modes.map(({ value }) => `${kind}:${value}`)));
  const withdrawn = MEDIUM_ORDER.flatMap((entry) => MEDIUMS[entry].modes.map((mode) => modeKey(entry, mode))).filter((key) => !kept.has(key));
  if (medium === "live") await reading(live);
  // A medium with every mode taken out isn't offered: open the first one that is.
  else if (studioModes(medium, withdrawn).length === 0) {
    const next = MEDIUM_ORDER.find((entry) => studioModes(entry, withdrawn).length > 0);
    if (!next) notFound();
    redirect(`/studio/create/${next}${prompt ? `?prompt=${encodeURIComponent(prompt)}` : ""}`);
  }
  // Only a video starts from someone's portrait.
  const found = cast && medium === "video" && content.characters ? await reading(character(cast)) : null;
  return <Create openedOn={medium} offerings={offered} withdrawn={withdrawn} models={named} initialPrompt={prompt ?? ""} cast={found && { slug: found.slug, name: found.name, image: found.image }} signedIn={who !== null} instanceName={name} defaults={defaults} live={live} characters={content.characters} />;
}
