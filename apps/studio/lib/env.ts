import { randomBytes } from "node:crypto";

const address = (name: string, fallback: string): string => new URL(process.env[name] || fallback).origin;

/** The Livepeer instance Studio runs on. The only thing it is told about that instance is this address. */
export const instanceUrl = (): string => address("LIVEPEER_URL", "http://localhost:3100");

/** Where people open Studio, which is where the instance sends them back to. */
export const appUrl = (): string => address("APP_URL", "http://localhost:3300");

/** On the process, because Next.js loads this file separately for the page, the proxy and each route. */
const run = globalThis as { studioSecret?: string };

/** Seals the cookies. In development one is made up for each run, so restarting signs everyone out. */
export function appSecret(): string {
  const secret = process.env.APP_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("Set APP_SECRET to 32 or more random characters.");
  return (run.studioSecret ??= randomBytes(32).toString("base64url"));
}
