import { i18nBuilder } from "keycloakify/login";

import type { ThemeName } from "../kc.gen";

/**
 * Keycloak's own messages, with the few this theme words its own way. Keycloak's are written for an
 * administrator's eye ("Account already exists", "Authenticate to link your account with google"); these
 * say what is happening to the person signing in.
 */
const { useI18n, ofTypeI18n } = i18nBuilder
  .withThemeName<ThemeName>()
  .withCustomTranslations({
    en: {
      doLogIn: "Sign in",
      doRegister: "Create account",
      registerTitle: "Create your account",
      noAccount: "New here?",
      backToLogin: "Sign in",
      doForgotPassword: "Forgot your password?",
      "passkey-doAuthenticate": "Use a passkey instead",
      invalidUserMessage: "That email and password don’t match an account.",
      errorTitle: "That didn’t work",
      pageExpiredTitle: "This page timed out",
      emailVerifyTitle: "Check your email",
      // After "You already have an account": the sign-in page that proves it.
      federatedIdentityConfirmReauthenticateMessage: "Enter your password to connect {0} to your account.",
      federatedIdentityConfirmLinkMessage: "An account here already uses the {0} {1}.",
      "webauthn-login-title": "Sign in with your passkey",
      "webauthn-doAuthenticate": "Use your passkey",
      updatePasswordTitle: "Choose a new password",
      doSubmit: "Continue",
    },
  })
  .build();

type I18n = typeof ofTypeI18n;

export { useI18n, type I18n };
