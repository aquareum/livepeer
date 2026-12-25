"use server";

import type { MediaItem, MediaKind, ReportReason } from "@livepeer/api-client/types";
import { redirect } from "next/navigation";

import { ask, library, remove, report, signedOut } from "@/lib/api";

/** Does what a screen asked for. Someone who was signed out meanwhile is told so, instead of seeing it fail. */
async function forPerson<T>(work: Promise<T>): Promise<T> {
  const done = await work.then((value) => ({ value }), (cause: unknown) => ({ cause }));
  if ("value" in done) return done.value;
  if (signedOut(done.cause)) redirect("/signed-out?notice=ended");
  throw done.cause;
}

export async function searchLibrary(filter: { query: string; kind?: MediaKind }): Promise<MediaItem[]> {
  return forPerson(library(filter));
}

export async function deleteItem(id: string): Promise<boolean> {
  return forPerson(remove(id));
}

export async function reportItem(id: string, reason: ReportReason, note: string | null): Promise<void> {
  await forPerson(report(id, reason, note));
}

/** Starts a conversation about an item. Answers with its id. */
export async function askAbout(item: Pick<MediaItem, "id" | "title" | "aspect" | "duration_seconds">): Promise<string> {
  return (await forPerson(ask(`Summarise “${item.title}” from my library and list the key moments with timestamps.`, item))).id;
}
