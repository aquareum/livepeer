import { randomBytes } from "node:crypto";

export const APP_NAME = "Postcard";

/** The Livepeer instance that makes the pictures. Only this app's server ever talks to it. */
export const instanceUrl = (): string => new URL(process.env.LIVEPEER_URL || "http://localhost:3100").origin;

/** The key this app pays with. It is the developer's, so it never leaves the server. */
export function apiKey(): string {
  const key = process.env.LIVEPEER_API_KEY;
  if (!key) throw new Error("Set LIVEPEER_API_KEY to a key from the instance.");
  return key;
}

/** On the process, because Next.js loads this file separately for the page and each route. */
const run = globalThis as { postcardSecret?: string };

/** Seals the cookie. In development one is made up for each run, so restarting empties everyone's album. */
export function appSecret(): string {
  const secret = process.env.APP_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("Set APP_SECRET to 32 or more random characters.");
  return (run.postcardSecret ??= randomBytes(32).toString("base64url"));
}
