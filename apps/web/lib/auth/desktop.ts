import "server-only";

import { timingSafeEqual } from "node:crypto";

import { env } from "../env";
import { mockMode } from "./secret";
import type { AuthProvider } from "./types";

/** The one person on an instance of their own. */
export const OWNER_ID = "usr_owner";
/** What the desktop app sends with everything its windows ask for. */
const KEY_HEADER = "x-studio-window";

/** Whether a request came from a window of the desktop app that runs this instance. True where no app does. */
export function fromDesktopWindow(headers: Pick<Headers, "get">): boolean {
  const key = env("DESKTOP_KEY");
  if (!key) return true;
  const [given, wanted] = [Buffer.from(headers.get(KEY_HEADER) ?? ""), Buffer.from(key)];
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/** Whether this instance is one person's own, run by the desktop app (docs/desktop.md). On sample data it has the sample people instead. */
export const onePersons = (): boolean => env("DESKTOP_KEY") !== undefined && !mockMode();

/**
 * One person's own instance, which has nobody to tell apart: whoever is at the app's window is its owner, with nothing to type.
 * Anything else that asks is turned away before it gets here (`testSignInRefused`).
 */
export const desktopProvider: AuthProvider = {
  id: "desktop",
  async authorizationUrl({ redirectUri, state }) {
    const url = new URL(redirectUri);
    url.searchParams.set("code", "owner");
    url.searchParams.set("state", state);
    return url.toString();
  },
  async exchange() {
    return { identity: { userId: OWNER_ID, name: env("DESKTOP_PERSON") ?? "You", email: null, role: "operator" }, emailVerified: false, authenticatedAt: Math.floor(Date.now() / 1000) };
  },
};
