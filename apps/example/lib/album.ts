import { cookies } from "next/headers";

import { appSecret } from "./env";
import { seal, unseal } from "./seal";

/**
 * Whose pictures are whose. To Livepeer every picture is this app's, made with its one key, so the app has to know
 * which person asked for each. An app with accounts would keep this in its database. This one keeps it in the person's
 * browser, in a cookie only this server can read or change.
 */
export interface Postcard {
  id: string;
  title: string;
  /** Null until it is made. `image` is the file's address, or null on sample data, which makes no file. */
  made: { image: string | null; hues: number[] } | null;
}

const COOKIE = "postcard_album";
/** As many as fit in one cookie, whatever they are called. */
const MOST = 9;
const TITLE = 60;

export const titled = (prompt: string): string => ([...prompt].length > TITLE ? `${[...prompt].slice(0, TITLE - 1).join("")}…` : prompt);

/** The album with a postcard put in it, first if it is new. The oldest go when it is full. */
export const withPostcard = (album: readonly Postcard[], card: Postcard): Postcard[] =>
  (album.some(({ id }) => id === card.id) ? album.map((kept) => (kept.id === card.id ? card : kept)) : [card, ...album]).slice(0, MOST);

export async function readAlbum(): Promise<Postcard[]> {
  const kept = (await cookies()).get(COOKIE)?.value;
  return (kept && unseal<Postcard[]>(kept, appSecret())) || [];
}

export async function keepAlbum(album: readonly Postcard[]): Promise<void> {
  (await cookies()).set(COOKIE, seal(album, appSecret()), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86_400 });
}
