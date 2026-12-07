import { createGetKcContextMock } from "keycloakify/login/KcContext";

import { KcPage, kcEnvDefaults, themeNames } from "./kc.gen";
import type { KcContextExtension, KcContextExtensionPerPage } from "./login/KcContext";
import { applyTheme } from "./login/theme";

/**
 * `pnpm dev` only. Shows a page on Keycloakify's sample data, with no Keycloak behind it:
 *   /?page=login.ftl            any page id; add &ui_theme=light, &state=refused|plain|confirm
 * The mark is the one the app serves in development.
 */
const { getKcContextMock } = createGetKcContextMock({
  kcContextExtension: { themeName: themeNames[0]!, properties: { ...kcEnvDefaults, IDENTITY_SYMBOL_URL: "/livepeer-symbol.svg", IDENTITY_BROWSE_URL: "http://localhost:3000/" } } satisfies KcContextExtension,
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
    // Someone Keycloak knows, asked to sign in again: what the console's confirmation before a change shows.
    if (state === "confirm") {
      overrides.usernameHidden = true;
      overrides.auth = { showUsername: true, showResetCredentials: false, attemptedUsername: "sam@example.test" };
      overrides.login = { username: "sam@example.test" };
      overrides.message = { type: "info", summary: "Please re-authenticate to continue" };
    }
    if (state === "refused") {
      overrides.login = { username: "ola@example.test" };
      overrides.messagesPerField = { existsError: (...fields: string[]) => fields.includes("password"), getFirstError: () => "That email and password don’t match an account.", exists: () => false, get: () => "", printIfExists: () => undefined };
    }
  }
  if (pageId === "login-idp-link-confirm.ftl") overrides.idpAlias = "google";
  applyTheme("");
  const kcContext = getKcContextMock({ pageId, overrides } as Parameters<typeof getKcContextMock>[0]);
  // The sample data asks for Keycloak's own five fields. These are what our realm asks for (realm.json).
  if (kcContext.pageId === "register.ftl") {
    const { email, firstName } = kcContext.profile.attributesByName;
    kcContext.profile.attributesByName = { email: { ...email!, validators: {} }, firstName: { ...firstName!, displayName: "Name" } };
  }
  return <KcPage kcContext={kcContext} />;
}
