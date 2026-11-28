import "server-only";

import { ConfigError, validateConfig, type InstanceConfig } from "@livepeer/config";
import type { CapabilityStore } from "@livepeer/api-client";
import type { InstanceSettings } from "@livepeer/operator-console";

import { forgetIdleConversations } from "../conversations";
import { effectiveInstance, forgetInstance, instance, type EffectiveInstance } from "../instance";
import { capabilityOf, settingsOf, withCapabilities, withSettings, type SavedCapability } from "../instance-overrides";
import { cleanLogo } from "./logo";
import { settingsStore } from "./settings-store";

/** A section of what the console saves: the Settings page's fields, or every capability's own settings. */
export type SettingsSection = "settings" | "capabilities";

/** Where the deployed config comes from, in words for the Settings page. */
function sourceOf(base: EffectiveInstance["base"]): string {
  return base.source === "file" ? (base.file ?? "the config file") : base.source === "environment" ? "the INSTANCE_CONFIG_JSON variable" : "the built-in preset";
}

export async function currentSettings(): Promise<{ settings: InstanceSettings; source: string; saved: boolean; ignored: boolean }> {
  const { config, base, saved, ignored } = await effectiveInstance();
  return { settings: settingsOf(config), source: sourceOf(base), saved: saved.settings, ignored: ignored.settings };
}

/** Whether capabilities have settings saved over the deployed config, and whether those are being left out. */
export async function capabilityOverrides(): Promise<{ source: string; saved: boolean; ignored: boolean }> {
  const { base, saved, ignored } = await effectiveInstance();
  return { source: sourceOf(base), saved: saved.capabilities, ignored: ignored.capabilities };
}

const problems = (error: unknown): string => (error instanceof ConfigError ? error.issues.map((issue) => `${issue.path || "config"} ${issue.message}`).join("; ") : "The settings couldn't be saved.");

/** Refused without `confirmed`: switching keeping chats off deletes every person's conversations on this server. */
export const UNCONFIRMED_FORGETTING = "Switching off keeping conversations deletes everyone's conversations on this server. Confirm it to save.";

/** Whether going to `next` stops this instance keeping conversations, which deletes them. */
async function stopsKeeping(next: boolean): Promise<boolean> {
  return ((await instance()).privacy?.retainChats ?? false) && !next;
}

/**
 * Saves the Settings page's fields over the deployed config, once the config is valid with them. A save that stops
 * the instance keeping conversations deletes them, so it needs `confirmed`, whoever sends it.
 */
export async function saveSettings(settings: InstanceSettings, confirmed = false): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!confirmed && (await stopsKeeping(settings.retainChats))) return { ok: false, error: UNCONFIRMED_FORGETTING };
  const symbol = cleanLogo(settings.logoSymbol);
  if (!symbol.ok) return { ok: false, error: `Symbol: ${symbol.error}` };
  const wordmark = cleanLogo(settings.logoWordmark);
  if (!wordmark.ok) return { ok: false, error: `Wordmark: ${wordmark.error}` };
  const cleaned: InstanceSettings = { ...settings, name: settings.name.trim(), domain: settings.domain.trim(), logoSymbol: symbol.value ?? "", logoWordmark: wordmark.value ?? "" };
  try {
    validateConfig(structuredClone(withSettings((await effectiveInstance()).base.config, cleaned)));
  } catch (error) {
    return { ok: false, error: problems(error) };
  }
  await settingsStore().saveSettings(cleaned);
  forgetInstance();
  await forgetChatsUnlessKept();
  return { ok: true };
}

/**
 * Forgets what the console saved for a section: the config the instance was deployed with applies again. A reset
 * that stops the instance keeping conversations deletes them, so it needs `confirmed`.
 */
export async function resetSettings(section: SettingsSection, confirmed = false): Promise<void> {
  if (section === "settings" && !confirmed && (await stopsKeeping((await effectiveInstance()).base.config.privacy?.retainChats ?? false))) throw new Error(UNCONFIRMED_FORGETTING);
  await settingsStore().reset(section);
  forgetInstance();
  await forgetChatsUnlessKept();
}

/** With keeping chats off, conversations idle past the window go now, so the Privacy page is true at once. */
async function forgetChatsUnlessKept(): Promise<void> {
  if (!((await instance()).privacy?.retainChats ?? false)) await forgetIdleConversations();
}

/**
 * Each capability's settings, read from the config this request is being served from and saved over the
 * deployed one. A change applies in this process at once, and in every other within a few seconds.
 */
export function configCapabilityStore(config: InstanceConfig): CapabilityStore {
  let current = config;
  return {
    read: (app) => capabilityOf(current, app),
    async reset() {
      await resetSettings("capabilities");
      current = (await effectiveInstance()).config;
    },
    async write(app, patch) {
      if (patch.markup != null && !(patch.markup >= 1)) throw new Error("A markup can't be less than 1.");
      const next: SavedCapability = { ...capabilityOf(current, app), ...patch };
      let changed: InstanceConfig;
      try {
        changed = validateConfig(structuredClone(withCapabilities(current, { [app]: next })));
      } catch (error) {
        throw new Error(problems(error));
      }
      await settingsStore().saveCapability(app, capabilityOf(changed, app));
      forgetInstance();
      current = changed;
    },
  };
}
