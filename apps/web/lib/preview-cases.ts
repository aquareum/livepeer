import type { InstanceConfig } from "@livepeer/config";

/** The ways an instance can be run, as docs/owner-and-merchant.md lists them, for looking at each one locally. */
export const PREVIEW_CASES = [
  { id: "owner", label: "Not selling, Studio off", about: "You pay. For your own code, or behind your own product." },
  { id: "owner-app", label: "Not selling, Studio on", about: "You pay. Your team uses Studio too." },
  { id: "merchant", label: "Selling, Studio off", about: "Customers of your own app pay this instance." },
  { id: "merchant-app", label: "Selling, Studio on", about: "Customers sign up here and pay this instance." },
] as const;

export type PreviewCase = (typeof PREVIEW_CASES)[number]["id"];

export const PREVIEW_COOKIE = "lp_preview";

export const isPreviewCase = (value: string | undefined): value is PreviewCase => PREVIEW_CASES.some((entry) => entry.id === value);

/** A config as it would be on an instance run that way. Its name, marks and everything else stay as they are. */
export function withPreview(config: InstanceConfig, preview: PreviewCase): InstanceConfig {
  const app = preview.endsWith("-app");
  const mode = preview.startsWith("owner") ? "owner" : "merchant";
  return {
    ...config,
    surfaces: { ...config.surfaces, app, mobile: app && config.surfaces.mobile === true, console: true, api: true, mcp: true },
    auth: { ...config.auth, signUp: mode === "merchant" && app ? "open" : "invite" },
    payments: { ...config.payments, mode },
    content: { ...config.content, characters: app },
  };
}
