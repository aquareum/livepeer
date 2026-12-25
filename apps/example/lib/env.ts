import { randomBytes } from "node:crypto";

/** What this app calls itself when it asks to be let in. The instance shows it to the person. */
export const APP_NAME = "Postcard";

const address = (name: string, fallback: string): string => new URL(process.env[name] || fallback).origin;

/** The Livepeer instance this app runs on. The only thing it knows about that instance is this address. */
export const instanceUrl = (): string => address("LIVEPEER_URL", "http://localhost:3100");

/** Where people open this app, which is where the instance sends them back to. */
export const appUrl = (): string => address("APP_URL", "http://localhost:3200");

/** On the process, because Next.js loads this file separately for the page, the proxy and each route. */
const run = globalThis as { postcardSecret?: string };

/** Seals the cookies. In development one is made up for each run, so restarting signs everyone out. */
export function appSecret(): string {
  const secret = process.env.APP_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("Set APP_SECRET to 32 or more random characters.");
  return (run.postcardSecret ??= randomBytes(32).toString("base64url"));
}
