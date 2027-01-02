import "server-only";

import type { NewAccounts } from "@livepeer/api-client";
import { eq, schema, sql, type Database } from "@livepeer/db";

import { storeOver } from "../data/database";
import { revalueCredits } from "../data/revalue";
import type { SavedCapability } from "../instance-overrides";

/** What the console has saved over the config the instance was deployed with. */
export interface SavedOverrides {
  /** The Settings page's fields as last saved, or null while the config's own apply. */
  settings: unknown | null;
  capabilities: Record<string, SavedCapability>;
}

/** How many credits a dollar is with these saved settings, or with none (null). */
export type RateOf = (saved: unknown) => number;

/** Where the console's changes are kept. The config itself is never written. */
export interface SettingsStore {
  read(): Promise<SavedOverrides>;
  /** `rateOf` says how many credits a dollar is with what is saved, so that what is kept in credits stays worth the same. */
  saveSettings(settings: unknown, rateOf: RateOf): Promise<void>;
  /** A capability's settings in full. Two operators changing different capabilities don't undo each other. */
  saveCapability(app: string, saved: SavedCapability): Promise<void>;
  /** What a new person's builder account starts with, as the Funding page last set it. Null while the config's own applies. */
  readNewAccounts(): Promise<NewAccounts | null>;
  saveNewAccounts(start: NewAccounts): Promise<void>;
  /** Forgets what was saved for one section, so the config the instance was deployed with applies again. */
  reset(section: "settings" | "capabilities", rateOf: RateOf): Promise<void>;
}

const { instanceSettings, capabilitySettings } = schema;
/** The Settings page's row of `instance_settings`, and the row for what new accounts start with. */
const ONLY = "instance";
const NEW_ACCOUNTS = "new-accounts";

/** A saved starting allowance, whatever was saved: anything not shaped like one reads as none. */
function newAccountsOf(saved: unknown): NewAccounts | null {
  const value = (typeof saved === "object" && saved !== null ? saved : {}) as { grantId?: unknown; allowance?: { amount?: unknown; currency?: unknown } };
  return typeof value.grantId === "string" && value.grantId !== "" && typeof value.allowance?.amount === "string" && /^\d+(\.\d{1,6})?$/.test(value.allowance.amount) && value.allowance.currency === "USD"
    ? { grantId: value.grantId, allowance: { amount: value.allowance.amount, currency: "USD" } }
    : null;
}

/** The console's changes in Postgres: one row for the Settings page, and a row per capability. */
export function postgresSettingsStore(db: Database): SettingsStore {
  /** Changes the Settings page's row, and with it what is kept in credits. One at a time, so that no two start from the same rate. */
  const change = (rateOf: RateOf, next: unknown, write: (tx: Pick<Database, "insert" | "delete">) => Promise<unknown>) =>
    db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('instance_settings'))`);
      const [row] = await tx.select().from(instanceSettings).where(eq(instanceSettings.id, ONLY));
      const [from, to] = [rateOf(row?.settings ?? null), rateOf(next)];
      await write(tx);
      if (from !== to) await revalueCredits(tx, to / from);
    });
  return {
    async read() {
      const [[saved], capabilities] = await Promise.all([db.select().from(instanceSettings).where(eq(instanceSettings.id, ONLY)), db.select().from(capabilitySettings)]);
      return { settings: saved?.settings ?? null, capabilities: Object.fromEntries(capabilities.map((row) => [row.app, { enabled: row.enabled, markup: row.markup }])) };
    },
    async saveSettings(settings, rateOf) {
      const values = { settings, updatedAt: new Date() };
      await change(rateOf, settings, (tx) => tx.insert(instanceSettings).values({ id: ONLY, ...values }).onConflictDoUpdate({ target: instanceSettings.id, set: values }));
    },
    async saveCapability(app, saved) {
      const values = { enabled: saved.enabled, markup: saved.markup, updatedAt: new Date() };
      await db.insert(capabilitySettings).values({ app, ...values }).onConflictDoUpdate({ target: capabilitySettings.app, set: values });
    },
    async readNewAccounts() {
      const [saved] = await db.select().from(instanceSettings).where(eq(instanceSettings.id, NEW_ACCOUNTS));
      return newAccountsOf(saved?.settings);
    },
    async saveNewAccounts(start) {
      const values = { settings: start, updatedAt: new Date() };
      await db.insert(instanceSettings).values({ id: NEW_ACCOUNTS, ...values }).onConflictDoUpdate({ target: instanceSettings.id, set: values });
    },
    async reset(section, rateOf) {
      if (section === "settings") await change(rateOf, null, (tx) => tx.delete(instanceSettings).where(eq(instanceSettings.id, ONLY)));
      else await db.delete(capabilitySettings);
    },
  };
}

/** The instance's own. */
export const settingsStore = storeOver(postgresSettingsStore);
