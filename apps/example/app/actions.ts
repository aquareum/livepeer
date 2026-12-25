"use server";

import { keepAlbum, readAlbum, titled, withPostcard } from "@/lib/album";
import { Refused, follow, make } from "@/lib/livepeer";

/** `made` once it is in the album, `making` while it isn't, or a sentence for the person about what went wrong. */
export type Outcome = { id: string; state: "making" | "made" } | { problem: string };

const TRY_OTHER_WORDS = "That picture couldn’t be made. Try describing it another way.";
const NOT_NOW = "Postcard can’t make pictures right now. Try again in a little while.";

/** Why is for whoever runs this app, in its log. The person is told only what they can do about it. */
function problem(cause: unknown): Outcome {
  console.error("Livepeer:", cause);
  return { problem: cause instanceof Refused && cause.status === 400 ? TRY_OTHER_WORDS : NOT_NOW };
}

export async function makePicture(prompt: string, ref: string): Promise<Outcome> {
  try {
    const { id } = await make(prompt, ref);
    await keepAlbum(withPostcard(await readAlbum(), { id, title: titled(prompt), made: null }));
    return { id, state: "making" };
  } catch (cause) {
    return problem(cause);
  }
}

export async function followPicture(id: string): Promise<Outcome> {
  const album = await readAlbum();
  const card = album.find((kept) => kept.id === id);
  // Every picture this app makes is under one key, so without this anyone could look at anyone's.
  if (!card) return { problem: "That picture isn’t in your album any more." };
  const found = await follow(id).catch((cause: unknown) => {
    // It isn't there any more. Anything else may pass, so the page asks again.
    if (cause instanceof Refused && cause.status === 404) return null;
    throw cause;
  });
  if (!found || found.state === "failed") {
    await keepAlbum(album.filter((kept) => kept !== card));
    return { problem: TRY_OTHER_WORDS };
  }
  const { state, image, hues } = found;
  if (state !== "succeeded") return { id, state: "making" };
  await keepAlbum(withPostcard(album, { ...card, made: { image, hues } }));
  return { id, state: "made" };
}
