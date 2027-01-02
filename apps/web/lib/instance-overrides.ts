import { modelOf, pricingOf, type InstanceConfig } from "@livepeer/config";
import type { InstanceSettings } from "@livepeer/console";

/**
 * What the console saves is state, laid over the config the instance was deployed with; the app never writes
 * that config. These are the two layers, as plain functions of a config: the Settings page's fields, and each
 * capability's own settings. Everything else in the config (`auth`, `mobile`, `engine`, whether there is a
 * console at all) can only be changed where the instance is deployed, so nobody locks themselves out or
 * repoints sign-in from a web form.
 */

/** One capability's settings as the console saved them, in place of what the config says of it. */
export interface SavedCapability {
  enabled: boolean;
  /** Null for no markup of its own. */
  markup: number | null;
}

/** The Settings page's view of a config. */
export function settingsOf(config: InstanceConfig): InstanceSettings {
  return {
    name: config.name,
    domain: config.domain ?? "",
    signUp: config.auth?.signUp ?? "open",
    mode: config.payments?.mode ?? null,
    showCredits: config.pricing?.showCredits ?? false,
    creditsPerUsd: pricingOf(config).creditsPerUsd,
    surfaces: { app: config.surfaces.app, api: config.surfaces.api, mcp: config.surfaces.mcp, mobile: config.surfaces.mobile ?? false, mobileConsole: config.surfaces.mobileConsole ?? false },
    characters: config.content?.characters ?? true,
    adultContent: config.content?.adultContent ?? false,
    primaryDark: config.theme?.dark?.primary ?? "",
    primaryLight: config.theme?.light?.primary ?? "",
    logoSymbol: config.logo?.symbol ?? "",
    logoWordmark: config.logo?.wordmark ?? "",
    logoTint: config.logo?.tint ?? true,
  };
}

const SIGN_UP: ReadonlyArray<InstanceSettings["signUp"]> = ["open", "invite", "closed"];

/**
 * Saved settings as the page's fields, whatever was saved: a field that is missing or of the wrong type,
 * because the page has gained or changed fields since, takes the config's own value.
 */
export function readSettings(saved: unknown, base: InstanceSettings): InstanceSettings {
  const value = (typeof saved === "object" && saved !== null ? saved : {}) as Record<string, unknown>;
  const text = (key: keyof InstanceSettings) => (typeof value[key] === "string" ? (value[key] as string) : (base[key] as string));
  const flag = (key: keyof InstanceSettings) => (typeof value[key] === "boolean" ? (value[key] as boolean) : (base[key] as boolean));
  const surfaces = (typeof value.surfaces === "object" && value.surfaces !== null ? value.surfaces : {}) as Record<string, unknown>;
  const surface = (key: keyof InstanceSettings["surfaces"]) => (typeof surfaces[key] === "boolean" ? (surfaces[key] as boolean) : base.surfaces[key]);
  return {
    name: text("name"),
    domain: text("domain"),
    signUp: SIGN_UP.find((entry) => entry === value.signUp) ?? base.signUp,
    mode: value.mode === "owner" || value.mode === "merchant" ? value.mode : base.mode,
    showCredits: flag("showCredits"),
    creditsPerUsd: typeof value.creditsPerUsd === "number" && value.creditsPerUsd > 0 ? value.creditsPerUsd : base.creditsPerUsd,
    surfaces: { app: surface("app"), api: surface("api"), mcp: surface("mcp"), mobile: surface("mobile"), mobileConsole: surface("mobileConsole") },
    characters: flag("characters"),
    adultContent: flag("adultContent"),
    primaryDark: text("primaryDark"),
    primaryLight: text("primaryLight"),
    logoSymbol: text("logoSymbol"),
    logoWordmark: text("logoWordmark"),
    logoTint: flag("logoTint"),
  };
}

/** A config with the Settings page's fields laid over it. */
export function withSettings(base: InstanceConfig, settings: InstanceSettings): InstanceConfig {
  const theme = {
    ...(settings.primaryDark ? { dark: { ...base.theme?.dark, primary: settings.primaryDark } } : {}),
    ...(settings.primaryLight ? { light: { ...base.theme?.light, primary: settings.primaryLight } } : {}),
  };
  const next: InstanceConfig = {
    ...base,
    name: settings.name.trim(),
    // The console stays as the config has it: it can't be switched off from inside itself.
    surfaces: { ...settings.surfaces, console: base.surfaces.console },
    auth: { ...base.auth, signUp: settings.signUp },
    content: { ...base.content, characters: settings.characters, adultContent: settings.adultContent },
  };
  if (settings.showCredits !== (base.pricing?.showCredits ?? false)) next.pricing = { ...base.pricing, showCredits: settings.showCredits };
  if (settings.creditsPerUsd !== pricingOf(base).creditsPerUsd) next.pricing = { ...next.pricing, creditsPerUsd: settings.creditsPerUsd };
  if (settings.mode) next.payments = { ...base.payments, mode: settings.mode };
  if (settings.domain.trim()) next.domain = settings.domain.trim();
  else delete next.domain;
  if (Object.keys(theme).length > 0) next.theme = theme;
  else delete next.theme;
  if (settings.logoSymbol || settings.logoWordmark) {
    next.logo = { ...(settings.logoSymbol ? { symbol: settings.logoSymbol } : {}), ...(settings.logoWordmark ? { wordmark: settings.logoWordmark } : {}), tint: settings.logoTint };
  } else delete next.logo;
  return next;
}

/** A capability's own settings, as a config has them. */
export function capabilityOf(config: InstanceConfig, app: string): SavedCapability {
  return {
    enabled: !(config.capabilities?.block ?? []).includes(app),
    markup: config.pricing?.markup?.perApp?.[app] ?? null,
  };
}

/** What holds for a capability, where users are served and charged from: one size of a model takes what is set for the model. */
export function heldBy(config: InstanceConfig, app: string): SavedCapability {
  const [own, model] = [capabilityOf(config, app), capabilityOf(config, modelOf(app))];
  return { enabled: own.enabled && model.enabled, markup: own.markup ?? model.markup };
}

/** The sizes of a model that have settings of their own in a config. */
export function sizesSet(config: InstanceConfig, model: string): string[] {
  const named = [...(config.capabilities?.block ?? []), ...Object.keys(config.pricing?.markup?.perApp ?? {})];
  return [...new Set(named)].filter((app) => app !== model && !app.includes("*") && modelOf(app) === model);
}

/**
 * A config with capabilities' saved settings laid over it: switched off is an exact entry in
 * `capabilities.block`, and its markup is `pricing.markup.perApp[app]`. The config's own patterns and overrides
 * are kept.
 */
export function withCapabilities(base: InstanceConfig, saved: Record<string, SavedCapability>): InstanceConfig {
  const apps = Object.keys(saved);
  if (apps.length === 0) return base;
  const block = (base.capabilities?.block ?? []).filter((rule) => !apps.includes(rule));
  const perApp = { ...base.pricing?.markup?.perApp };
  for (const [app, settings] of Object.entries(saved)) {
    if (!settings.enabled) block.push(app);
    if (settings.markup === null) delete perApp[app];
    else perApp[app] = settings.markup;
  }
  const { perApp: _markups, ...markup } = base.pricing?.markup ?? {};
  return {
    ...base,
    capabilities: { ...base.capabilities, block },
    pricing: { ...base.pricing, markup: { ...markup, ...(Object.keys(perApp).length > 0 ? { perApp } : {}) } },
  };
}
