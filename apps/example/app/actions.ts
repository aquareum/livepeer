"use server";

import { Refused, follow, make, pictureApp, signedOut, type Making } from "@/lib/livepeer";

export type Outcome = { making: Making } | { refused: string; signedOut: boolean };

/** A refusal is the instance's own sentence. Anything else is thrown, and the page says it couldn't reach it. */
const refusal = (cause: unknown): Outcome => {
  if (!(cause instanceof Refused)) throw cause;
  return { refused: signedOut(cause) ? "You’ve been signed out. Sign in to carry on." : cause.message, signedOut: signedOut(cause) };
};

export async function makePicture(prompt: string, ref: string): Promise<Outcome> {
  try {
    const app = await pictureApp();
    if (!app) return { refused: "Nothing here can make a picture right now.", signedOut: false };
    return { making: await make(app, prompt, ref) };
  } catch (cause) {
    return refusal(cause);
  }
}

export async function followPicture(id: string): Promise<Outcome> {
  try {
    return { making: await follow(id) };
  } catch (cause) {
    return refusal(cause);
  }
}
