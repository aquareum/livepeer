/**
 * Light or dark, and the instance's own colours. The app says which theme the person is using when it sends
 * them here (`ui_theme` on the address); that is kept for the pages after the first, whose addresses are
 * Keycloak's own. With nothing said, dark: the app's default.
 */
const KEY = "livepeer-theme";

export type Mode = "light" | "dark";

export function resolveMode(search: string, stored: string | null): Mode {
  const asked = new URLSearchParams(search).get("ui_theme");
  if (asked === "light" || asked === "dark") return asked;
  return stored === "light" ? "light" : "dark";
}

/** The instance's overrides for one mode, as CSS declarations. Anything that isn't a plain token is left out. */
export function tokenOverrides(theme: string, mode: Mode): [string, string][] {
  if (!theme) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(theme);
  } catch {
    return [];
  }
  const tokens = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>)[mode] : null;
  if (!tokens || typeof tokens !== "object") return [];
  return Object.entries(tokens as Record<string, unknown>).flatMap(([name, value]): [string, string][] =>
    /^[a-z][a-z0-9-]*$/.test(name) && typeof value === "string" && /^[#(),.%/\w\s-]+$/.test(value) ? [[`--${name}`, value]] : [],
  );
}

export function applyTheme(theme: string): void {
  let stored: string | null = null;
  try {
    stored = sessionStorage.getItem(KEY);
  } catch {
    // No storage: each page decides from its own address.
  }
  const mode = resolveMode(window.location.search, stored);
  try {
    sessionStorage.setItem(KEY, mode);
  } catch {
    // Non-persistent is fine.
  }
  const root = document.documentElement;
  root.dataset.theme = mode;
  for (const [name, value] of tokenOverrides(theme, mode)) root.style.setProperty(name, value);
}
