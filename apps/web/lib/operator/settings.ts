import "server-only";

import { ConfigError, modeOf, pricingOf, validateConfig, type InstanceConfig } from "@livepeer/config";
import { giveWay, type CapabilityStore } from "@livepeer/api-client";
import { creditRateProblem, type InstanceSettings } from "@livepeer/console";

import { effectiveInstance, forgetInstance, settledOver, type EffectiveInstance } from "../instance";
import { capabilityOf, heldBy, settingsOf, sizesSet, withCapabilities, withSettings, type SavedCapability } from "../instance-overrides";
import { cleanLogo } from "./logo";
import { settingsStore, type RateOf } from "./settings-store";

/** A section of what the console saves: the Settings page's fields, or every capability's own settings. */
export type SettingsSection = "settings" | "capabilities";

/** Where the deployed config comes from, in words for the Settings page. */
function sourceOf(base: EffectiveInstance["base"]): string {
  return base.source === "file" ? (base.file ?? "the config file") : base.source === "environment" ? "the INSTANCE_CONFIG_JSON variable" : "the built-in preset";
}

/** The Settings page's fields as the instance runs now, and `deployedSelling`: whether the config under them sells, whatever was saved since. */
export async function currentSettings(): Promise<{ settings: InstanceSettings; source: string; saved: boolean; ignored: boolean; deployedSelling: boolean }> {
  const { config, base, saved, ignored } = await effectiveInstance();
  return { settings: settingsOf(config), source: sourceOf(base), saved: saved.settings, ignored: ignored.settings, deployedSelling: modeOf(base.config) === "merchant" };
}

/** Whether capabilities have settings saved over the deployed config, and whether those are being left out. */
export async function capabilityOverrides(): Promise<{ source: string; saved: boolean; ignored: boolean }> {
  const { base, saved, ignored } = await effectiveInstance();
  return { source: sourceOf(base), saved: saved.capabilities, ignored: ignored.capabilities };
}

const problems = (error: unknown): string => (error instanceof ConfigError ? error.issues.map((issue) => `${issue.path || "config"} ${issue.message}`).join("; ") : "The settings couldn't be saved.");

/** How many credits a dollar is over the deployed config, with what was saved or without it. */
const rateOver = (base: InstanceConfig): RateOf => (saved) => pricingOf((saved === null ? null : settledOver(base, saved)) ?? base).creditsPerUsd;

/** Saves the Settings page's fields over the deployed config, once the config is valid with them. */
export async function saveSettings(settings: InstanceSettings): Promise<{ ok: true } | { ok: false; error: string }> {
  const symbol = cleanLogo(settings.logoSymbol);
  if (!symbol.ok) return { ok: false, error: `Symbol: ${symbol.error}` };
  const wordmark = cleanLogo(settings.logoWordmark);
  if (!wordmark.ok) return { ok: false, error: `Wordmark: ${wordmark.error}` };
  const cleaned: InstanceSettings = { ...settings, name: settings.name.trim(), domain: settings.domain.trim(), logoSymbol: symbol.value ?? "", logoWordmark: wordmark.value ?? "" };
  const { base, config } = await effectiveInstance();
  // One the instance was deployed with stands, whatever it is, until someone changes it.
  const rate = cleaned.creditsPerUsd === pricingOf(config).creditsPerUsd ? null : creditRateProblem(cleaned.creditsPerUsd);
  if (rate) return { ok: false, error: rate };
  try {
    validateConfig(structuredClone(withSettings(base.config, cleaned)));
  } catch (error) {
    return { ok: false, error: problems(error) };
  }
  // The deployed config's own rate isn't kept, so that it still applies when that is changed.
  const { creditsPerUsd, ...rest } = cleaned;
  const own = creditsPerUsd !== pricingOf(base.config).creditsPerUsd;
  await settingsStore().saveSettings(own ? cleaned : rest, rateOver(base.config));
  forgetInstance();
  return { ok: true };
}

const SETTING_NAMES: Record<Exclude<keyof InstanceSettings, "surfaces">, string> = {
  name: "name", domain: "domain", signUp: "sign-up", mode: "selling", showCredits: "credits for customers", creditsPerUsd: "credits in a dollar", characters: "characters", adultContent: "adult content",
  primaryDark: "dark colour", primaryLight: "light colour", logoSymbol: "symbol", logoWordmark: "wordmark", logoTint: "logo tint",
};
const SURFACE_NAMES: Record<keyof InstanceSettings["surfaces"], string> = { app: "Studio", api: "API", mcp: "MCP server", mobile: "phone apps", mobileConsole: "console on phones" };

/** Which settings a save changed, for the console's record: "Changed sign-up to open, MCP server off." A logo is only named, since it can be a whole image. */
export function settingsChange(before: InstanceSettings, after: InstanceSettings): string {
  const value = (of: unknown): string => (typeof of === "boolean" ? (of ? " on" : " off") : typeof of === "number" ? ` to ${of.toLocaleString("en-US")}` : typeof of === "string" && of !== "" && !of.startsWith("data:") ? ` to ${of === "owner" ? "off" : of === "merchant" ? "on" : of.slice(0, 60)}` : "");
  const changed = [
    ...(Object.keys(SETTING_NAMES) as Array<keyof typeof SETTING_NAMES>).filter((key) => before[key] !== after[key]).map((key) => SETTING_NAMES[key] + value(after[key])),
    ...(Object.keys(SURFACE_NAMES) as Array<keyof typeof SURFACE_NAMES>).filter((key) => before.surfaces[key] !== after.surfaces[key]).map((key) => SURFACE_NAMES[key] + value(after.surfaces[key])),
  ];
  return changed.length > 0 ? `Changed ${changed.join(", ")}.` : "Saved with nothing changed.";
}

/** Forgets what the console saved for a section: the config the instance was deployed with applies again. */
export async function resetSettings(section: SettingsSection): Promise<void> {
  await settingsStore().reset(section, rateOver((await effectiveInstance()).base.config));
  forgetInstance();
}

/**
 * Each capability's settings, read from the config this request is being served from and saved over the
 * deployed one. A change applies in this process at once, and in every other within a few seconds.
 */
export function configCapabilityStore(config: InstanceConfig): CapabilityStore {
  let current = config;
  return {
    read: (app) => heldBy(current, app),
    async reset() {
      await resetSettings("capabilities");
      current = (await effectiveInstance()).config;
    },
    async write(app, patch) {
      if (patch.markup != null && !(patch.markup >= 1)) throw new Error("A markup can't be less than 1.");
      const next: Record<string, SavedCapability> = { [app]: { ...capabilityOf(current, app), ...patch } };
      // A model's sizes give up what they had of their own, so that what is set for it holds for all of them.
      for (const size of sizesSet(current, app)) next[size] = giveWay(capabilityOf(current, size), patch);
      let changed: InstanceConfig;
      try {
        changed = validateConfig(structuredClone(withCapabilities(current, next)));
      } catch (error) {
        throw new Error(problems(error));
      }
      for (const saved of Object.keys(next)) await settingsStore().saveCapability(saved, capabilityOf(changed, saved));
      forgetInstance();
      current = changed;
    },
  };
}
