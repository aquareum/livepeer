import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import type { ServerProgram } from "@livepeer/api-client";

import { sessionSecret } from "../auth/secret";

/** Long enough for a program's helper to ask about it, and no use to anyone afterwards. */
const LASTS_MS = 30_000;

const sign = (program: string, body: string): string => createHmac("sha256", sessionSecret()).update(`server-log\n${program}\n${body}`).digest("base64url");

/**
 * What the console shows a program's helper when it asks for the program's log. The helper can't tell who wrote it, so it
 * asks this instance (`/api/server-logs/ticket`). It is for one program, so a helper that is given one can't use it on another.
 */
export function writeTicket(program: ServerProgram, now = Date.now()): string {
  const body = `${now + LASTS_MS}.${randomBytes(12).toString("base64url")}`;
  return `${body}.${sign(program, body)}`;
}

export function ticketIsOurs(program: string, ticket: string, now = Date.now()): boolean {
  const [until = "", salt = "", signature = "", ...more] = ticket.split(".");
  if (more.length > 0 || !/^\d{1,16}$/.test(until) || Number(until) < now || Number(until) > now + LASTS_MS) return false;
  const [given, right] = [Buffer.from(signature), Buffer.from(sign(program, `${until}.${salt}`))];
  return given.length === right.length && timingSafeEqual(given, right);
}
