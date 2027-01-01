import "server-only";

import { randomBytes } from "node:crypto";

import type { TrustedApp } from "@livepeer/api-client";
import { hasOwnBrand } from "@livepeer/config";
import { desc, eq, notInArray, schema, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { instance } from "../instance";
import { operatorAudit } from "../operator-devices";
import type { TrustedAppAccess } from "../public-api/operations";
import { studioCallback } from "../studio-app";
import { audienceOf } from "./audience";
import { onThisComputer } from "./clients";
import { isDesktopStudio } from "./desktop-studio";
import { DESKTOP_APP_ID, STUDIO_APP_ID } from "./store";

const { trustedApps: apps } = schema;

/** The instance's own Studio. It has a row because connections refer to one, and is neither listed nor removed: it goes with the instance. */
const STUDIO = { id: STUDIO_APP_ID, name: "Studio", redirectUri: "/studio/callback" };

/** Livepeer Studio on a computer, kept the same way. Nothing is found by its address, which is a different port each time. */
const DESKTOP = { id: DESKTOP_APP_ID, name: "Livepeer Studio", redirectUri: "desktop" };
const BUILT_IN = [STUDIO.id, DESKTOP.id];

const MAX_NAME = 60;
const MAX_ADDRESS = 500;

/** An app that can't be trusted as it was described, in words for whoever described it. */
export class TrustedAppRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrustedAppRefused";
  }
}

const shown = (row: typeof apps.$inferSelect): TrustedApp => ({ id: row.id, name: row.name, redirect_uri: row.redirectUri, created_at: row.createdAt.toISOString() });

/**
 * The address as the app will send it, or a refusal. An address on someone's own computer can be answered by any
 * program there, so it is only taken by an instance that runs on one itself, for building an app against.
 */
function addressOf(typed: string, origin: string): string {
  const address = typed.trim();
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || address.length > MAX_ADDRESS || url.hash || url.username || url.password) throw new TrustedAppRefused("Enter the full address, such as https://app.example.com/callback.");
  if (url.protocol === "https:" && !onThisComputer(url)) return address;
  if (url.protocol === "http:" && onThisComputer(url) && onThisComputer(new URL(origin))) return address;
  throw new TrustedAppRefused("The address has to start with https:// and be on the internet.");
}

export interface TrustedApps extends Omit<TrustedAppAccess, "add"> {
  /** `origin` is this instance's own address. */
  add(...given: [...Parameters<TrustedAppAccess["add"]>, origin: string]): Promise<TrustedApp>;
  /** The app whose people are sent back to an address, when an owner trusts it. */
  at(redirectUri: string): Promise<TrustedApp | null>;
  /** The instance's own Studio, where it runs as an app of its own. */
  studio(): Promise<TrustedApp>;
  /** Livepeer Studio on someone's computer, whose people are asked each time. */
  desktop(): Promise<TrustedApp>;
}

function trustedAppsOver(db: Database): TrustedApps {
  return {
    async at(redirectUri) {
      const [row] = await db.select().from(apps).where(eq(apps.redirectUri, redirectUri)).limit(1);
      return row ? shown(row) : null;
    },
    async studio() {
      await db.insert(apps).values({ ...STUDIO, createdAt: new Date() }).onConflictDoNothing();
      const [row] = await db.select().from(apps).where(eq(apps.id, STUDIO.id)).limit(1);
      if (!row) throw new Error("Studio couldn't be recorded as one of the instance's apps.");
      const config = await instance();
      return { ...shown(row), name: hasOwnBrand(config) ? config.name : `${config.name} Studio` };
    },
    async desktop() {
      const createdAt = new Date();
      await db.insert(apps).values({ ...DESKTOP, createdAt }).onConflictDoNothing();
      return shown({ ...DESKTOP, createdAt });
    },
    async list() {
      return (await db.select().from(apps).where(notInArray(apps.id, BUILT_IN)).orderBy(desc(apps.createdAt), desc(apps.id))).map(shown);
    },
    async add(actor, input, origin) {
      const name = input.name.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim();
      if (!name || name.length > MAX_NAME) throw new TrustedAppRefused(`Give the app a name of up to ${MAX_NAME} characters.`);
      const redirectUri = addressOf(input.redirectUri, origin);
      const [row] = await db.insert(apps).values({ id: `app_${randomBytes(9).toString("base64url")}`, name, redirectUri, createdAt: new Date() }).onConflictDoNothing().returning();
      if (!row) throw new TrustedAppRefused("An app with that address is already in the list.");
      await operatorAudit().write("change", { ...actor, deviceId: null, deviceName: null }, { operation: "operator_trust_app", target: row.id, detail: new URL(redirectUri).host.slice(0, 120) });
      return shown(row);
    },
    /** Everyone's connection to it goes with it (`agent_connections.trusted_app_id`). */
    async remove(actor, id) {
      if (BUILT_IN.includes(id)) return false;
      const rows = await db.delete(apps).where(eq(apps.id, id)).returning({ id: apps.id });
      if (rows.length === 0) return false;
      await operatorAudit().write("change", { ...actor, deviceId: null, deviceName: null }, { operation: "operator_stop_trusting_app", target: id, detail: "removed" });
      return true;
    },
  };
}

/** The app whose people are sent back to an address: one the owner trusts, or the instance's own Studio. */
export const appAt = (redirectUri: string, origin: string): Promise<TrustedApp | null> => (redirectUri === studioCallback(origin) ? trustedApps().studio() : trustedApps().at(redirectUri));

/** The app someone is on their way to when they are asked to sign in, so the page can say its name. Null for the instance itself. */
export async function appBeyond(next: string, origin: string): Promise<TrustedApp | null> {
  const { pathname, searchParams } = new URL(next, "http://instance.invalid");
  const redirectUri = pathname === "/connect/approve" ? searchParams.get("redirect_uri") : null;
  const resource = searchParams.get("resource");
  if (!redirectUri || !resource || audienceOf(resource, origin) !== "api") return null;
  return isDesktopStudio(redirectUri) ? trustedApps().desktop() : appAt(redirectUri, origin);
}

/** The apps an owner trusts to sign people in (`docs/agents.md`, "Apps an owner trusts"). */
export const trustedApps = storeOver(trustedAppsOver);
