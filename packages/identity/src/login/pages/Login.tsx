import { Button } from "@livepeer/ui";
import { kcSanitize } from "keycloakify/lib/kcSanitize";
import { useScript } from "keycloakify/login/pages/Login.useScript";
import type { PageProps } from "keycloakify/login/pages/PageProps";
import { KeyRound } from "lucide-react";
import { useEffect, useState } from "react";

import { ERROR_CLASS, FIELD_CLASS, LABEL_CLASS } from "../classes";
import { PasswordField } from "../components/password-field";
import { Divider, Providers } from "../components/providers";
import { confirmingAs } from "../confirming";
import { Notice, Shell, instanceName } from "../components/shell";
import type { I18n } from "../i18n";
import type { KcContext } from "../KcContext";

const PASSKEY_BUTTON = "authenticateWebAuthnButton";

/**
 * Sign in: the realm's identity providers, then an email address and a password, then a passkey. The same
 * order and the same card as the app's own sign-in page, which is where most people come from.
 *
 * It is also where someone already signed in confirms it is them, when an app asks Keycloak to ask again
 * (`confirmingAs`). The page then says so, names them, and offers the same ways to prove it and one way to
 * be someone else. It has nothing for a newcomer or a visitor, who can't be here.
 */
export default function Login({ kcContext, i18n }: PageProps<Extract<KcContext, { pageId: "login.ftl" }>, I18n>) {
  const { social, realm, url, usernameHidden, login, auth, registrationDisabled, message, messagesPerField, enableWebAuthnConditionalUI, authenticators } = kcContext;
  const { msg, msgStr } = i18n;
  const [sending, setSending] = useState(false);
  const name = instanceName(kcContext);
  // The way back for someone who only wanted a look: an address of the instance's own, or nothing.
  const browse = /^https?:\/\//.test(kcContext.properties.IDENTITY_BROWSE_URL) ? kcContext.properties.IDENTITY_BROWSE_URL : "";
  // An instance without the user app has only its developer pages to show.
  const docsOnly = browse.endsWith("/developers");

  const confirming = confirmingAs(kcContext);
  const title = confirming ? "Confirm it’s you" : `Sign in to ${name}`;

  useScript({ webAuthnButtonId: PASSKEY_BUTTON, kcContext, i18n });
  useEffect(() => {
    document.title = confirming ? title : msgStr("loginTitle", name);
  }, [confirming, title, msgStr, name]);

  const refused = messagesPerField.existsError("username", "password");
  const providers = realm.password ? (social?.providers ?? []) : [];
  const canRegister = realm.password && realm.registrationAllowed && !registrationDisabled;
  const emailLabel = !realm.loginWithEmailAllowed ? msg("username") : !realm.registrationEmailAsUsername ? msg("usernameOrEmail") : msg("email");

  return (
    <Shell
      kcContext={kcContext}
      title={title}
      lead={
        confirming ? (
          <>
            <span className="break-all text-foreground">{confirming}</span>
            <br />
            Not you?{" "}
            <a id="reset-login" href={url.loginRestartFlowUrl} className="text-foreground underline underline-offset-2">
              Use another account
            </a>
          </>
        ) : undefined
      }
      footer={
        confirming ? undefined : canRegister || browse ? (
          <>
            {canRegister ? (
              <p>
                {msg("noAccount")} <a href={url.registrationUrl}>Create an account</a>.
              </p>
            ) : null}
            {browse ? (
              <p className={canRegister ? "mt-1" : undefined}>
                Or <a href={browse}>{docsOnly ? "read the docs" : "look around"} without an account</a>.
              </p>
            ) : null}
          </>
        ) : undefined
      }
    >
      {/* Keycloak's own line for a confirmation, "Please re-authenticate to continue", is what the title now says. */}
      {message !== undefined && !refused && !(confirming && message.type === "info") ? (
        <Notice kind={message.type}>
          <span dangerouslySetInnerHTML={{ __html: kcSanitize(message.summary) }} />
        </Notice>
      ) : null}

      <div className="mt-7">
        {providers.length > 0 ? (
          <>
            <Providers providers={providers} label={(provider) => `Continue with ${provider}`} />
            <Divider>or</Divider>
          </>
        ) : null}

        {realm.password ? (
          <form id="kc-form-login" action={url.loginAction} method="post" onSubmit={() => setSending(true)} className="flex flex-col gap-4">
            {!usernameHidden ? (
              <div>
                <label htmlFor="username" className={LABEL_CLASS}>
                  {emailLabel}
                </label>
                <input
                  id="username"
                  name="username"
                  type={realm.loginWithEmailAllowed && realm.registrationEmailAsUsername ? "email" : "text"}
                  defaultValue={login.username ?? ""}
                  autoFocus={!login.username}
                  autoComplete={enableWebAuthnConditionalUI ? "username webauthn" : "username"}
                  aria-invalid={refused}
                  placeholder="you@example.com"
                  className={FIELD_CLASS}
                />
              </div>
            ) : null}

            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <label htmlFor="password" className="text-caption font-medium text-foreground">
                  {msg("password")}
                </label>
                {realm.resetPasswordAllowed ? (
                  <a href={url.loginResetCredentialsUrl} className="text-caption text-muted-foreground transition-colors hover:text-foreground">
                    {msg("doForgotPassword")}
                  </a>
                ) : null}
              </div>
              <PasswordField id="password" name="password" autoComplete="current-password" autoFocus={Boolean(login.username)} aria-invalid={refused} show={msgStr("showPassword")} hide={msgStr("hidePassword")} />
              {refused ? <span id="input-error" aria-live="polite" className={`mt-1.5 ${ERROR_CLASS}`} dangerouslySetInnerHTML={{ __html: kcSanitize(messagesPerField.getFirstError("username", "password")) }} /> : null}
            </div>

            {realm.rememberMe && !usernameHidden ? (
              <label className="flex items-center gap-2 text-body text-muted-foreground">
                <input id="rememberMe" name="rememberMe" type="checkbox" defaultChecked={Boolean(login.rememberMe)} className="size-4 accent-[var(--primary)]" />
                {msg("rememberMe")}
              </label>
            ) : null}

            <input type="hidden" id="id-hidden-input" name="credentialId" value={auth.selectedCredential ?? ""} />
            <Button type="submit" id="kc-login" name="login" variant="primary" size="lg" disabled={sending} className="mt-1 w-full">
              {confirming ? "Confirm" : msg("doLogIn")}
            </Button>
          </form>
        ) : null}

        {enableWebAuthnConditionalUI ? (
          <>
            {/* Keycloak's passkey script fills this form in and sends it. */}
            <form id="webauth" action={url.loginAction} method="post">
              <input type="hidden" id="clientDataJSON" name="clientDataJSON" />
              <input type="hidden" id="authenticatorData" name="authenticatorData" />
              <input type="hidden" id="signature" name="signature" />
              <input type="hidden" id="credentialId" name="credentialId" />
              <input type="hidden" id="userHandle" name="userHandle" />
              <input type="hidden" id="error" name="error" />
            </form>
            {authenticators !== undefined && authenticators.authenticators.length !== 0 ? (
              <form id="authn_select">
                {authenticators.authenticators.map((authenticator) => (
                  <input key={authenticator.credentialId} type="hidden" name="authn_use_chk" readOnly value={authenticator.credentialId} />
                ))}
              </form>
            ) : null}
            <button id={PASSKEY_BUTTON} type="button" className="mx-auto mt-5 flex cursor-pointer items-center justify-center gap-2 text-body text-muted-foreground transition-colors hover:text-foreground">
              <KeyRound className="size-4" aria-hidden />
              {msg("passkey-doAuthenticate")}
            </button>
          </>
        ) : null}
      </div>
    </Shell>
  );
}
