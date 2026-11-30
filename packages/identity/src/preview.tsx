import { createGetKcContextMock } from "keycloakify/login/KcContext";

import { KcPage, kcEnvDefaults, themeNames } from "./kc.gen";
import type { KcContextExtension, KcContextExtensionPerPage } from "./login/KcContext";
import { applyTheme } from "./login/theme";

/**
 * `pnpm dev` only. Shows a page on Keycloakify's sample data, with no Keycloak behind it:
 *   /?page=login.ftl            any page id; add &ui_theme=light, &state=refused|google|linking
 * The mark is the one the app serves in development.
 */
const { getKcContextMock } = createGetKcContextMock({
  kcContextExtension: { themeName: themeNames[0]!, properties: { ...kcEnvDefaults, IDENTITY_SYMBOL_URL: "/livepeer-symbol.svg" } } satisfies KcContextExtension,
  kcContextExtensionPerPage: {} satisfies KcContextExtensionPerPage,
  overrides: { realm: { displayName: "Livepeer", registrationEmailAsUsername: true, internationalizationEnabled: false } },
  overridesPerPage: {},
});

const GOOGLE = { alias: "google", providerId: "google", displayName: "Google", loginUrl: "#", iconClasses: "" };

export default function Preview() {
  const params = new URLSearchParams(window.location.search);
  const pageId = (params.get("page") ?? "login.ftl") as Parameters<typeof getKcContextMock>[0]["pageId"];
  const state = params.get("state");
  const overrides: Record<string, unknown> = {};
  if (pageId === "login.ftl") {
    overrides.enableWebAuthnConditionalUI = true;
    overrides.realm = { resetPasswordAllowed: false, rememberMe: false };
    if (state !== "plain") overrides.social = { displayInfo: true, providers: [GOOGLE] };
    if (state === "refused") {
      overrides.login = { username: "ola@example.test" };
      overrides.messagesPerField = { existsError: (...fields: string[]) => fields.includes("password"), getFirstError: () => "That email and password don’t match an account.", exists: () => false, get: () => "", printIfExists: () => undefined };
    }
    if (state === "linking") {
      overrides.login = { username: "ola@example.test" };
      overrides.social = { displayInfo: false, providers: [] };
      overrides.message = { type: "info", summary: "Enter your password to connect Google to your account." };
    }
  }
  if (pageId === "login-idp-link-confirm.ftl") overrides.idpAlias = "google";
  applyTheme("");
  return <KcPage kcContext={getKcContextMock({ pageId, overrides } as Parameters<typeof getKcContextMock>[0])} />;
}
