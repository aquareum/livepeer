/**
 * Where Studio is inside its own window. It never changes, because what the window keeps (who is signed in, chats,
 * memories) is kept by address. Where another program has this port, the window alone is told where it really leads (`main.ts`).
 */
export const OWN = "http://localhost:47100";
/** Where a gateway sends someone back to. Gateways know the desktop app by this path (`apps/web/lib/agents/desktop-studio.ts`). */
export const SIGNED_IN = "/studio/signed-in";
/** What Studio's server takes requests by. Only the window has the key (`apps/studio/lib/env.ts`). */
export const KEY_HEADER = "x-studio-window";

const parsed = (address: string): URL | null => (URL.canParse(address) ? new URL(address) : null);
const onThisComputer = ({ hostname }: URL): boolean => hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";

export const isOwn = (address: string): boolean => parsed(address)?.origin === OWN;

export type Product = "studio" | "console";
/** Which of the two a page of the app's own is in, or null on the way between them. */
export function productAt(address: string): Product | null {
  const [, first] = (isOwn(address) ? parsed(address)?.pathname : "")?.split("/") ?? [];
  return first === "studio" || first === "console" ? first : null;
}

/** Whether an address may be handed to the browser or fetched: the web, or something this person runs on this computer. */
export function isWeb(address: string): boolean {
  const url = parsed(address);
  return url !== null && (url.protocol === "https:" || (url.protocol === "http:" && onThisComputer(url)));
}

/** The `state` of a sign-in that will come back to this app, or null for any other page. */
export function signInState(address: string, returnTo: string): string | null {
  const asked = parsed(address)?.searchParams;
  return asked?.get("redirect_uri") === returnTo ? asked.get("state") || null : null;
}

/** A name for a file being saved, with nothing in it that could put it in another folder. */
export function fileName(said: unknown): string {
  const name = typeof said === "string" ? said.replace(/[\p{C}/\\:*?"<>|]/gu, "-").replace(/^\.+/, "").trim().slice(0, 120) : "";
  return name || "Livepeer";
}
