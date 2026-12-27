import { Button } from "@livepeer/ui";
import { browserLabel } from "@livepeer/ui/browser-label";
import type { PageProps } from "keycloakify/login/pages/PageProps";
import { useScript } from "keycloakify/login/pages/WebauthnRegister.useScript";
import { useEffect } from "react";

import { Notice, Shell, instanceName } from "../components/shell";
import type { I18n } from "../i18n";
import type { KcContext } from "../KcContext";

const BUTTON = "authenticateWebAuthnButton";

/**
 * Adding a passkey. Keycloak's own page asks for a name in the browser's prompt box once the passkey is made,
 * and offers to sign out everywhere else. A passkey is named after the browser it was made in here, which is
 * how its person will know it, so there is one thing to press.
 */
export default function WebauthnRegister({ kcContext, i18n }: PageProps<Extract<KcContext, { pageId: "webauthn-register.ftl" }>, I18n>) {
  const { url, isSetRetry, isAppInitiatedAction, message } = kcContext;
  const name = instanceName(kcContext);
  useScript({ authButtonId: BUTTON, kcContext, i18n });

  useEffect(() => {
    document.title = `Add a passkey · ${name}`;
    // Keycloak's script asks for the name with this and keeps what it answers.
    window.prompt = () => browserLabel(navigator.userAgent);
  }, [name]);

  return (
    <Shell kcContext={kcContext} title="Add a passkey" lead={`Next time, sign in to ${name} with your face, fingerprint or screen lock. There’s nothing to type or remember.`}>
      {message?.type === "error" ? <Notice kind="error">That passkey wasn’t added. Try again when you’re ready.</Notice> : null}
      <form id="register" action={url.loginAction} method="post">
        {["clientDataJSON", "attestationObject", "publicKeyCredentialId", "authenticatorLabel", "transports", "authenticatorAttachment", "error"].map((field) => (
          <input key={field} type="hidden" id={field} name={field} />
        ))}
      </form>
      <div className="mt-7 flex flex-col gap-4">
        <Button id={BUTTON} variant="primary" size="lg" className="w-full">Add a passkey</Button>
        {isAppInitiatedAction && !isSetRetry ? (
          <form action={url.loginAction} method="post" className="text-center">
            <button type="submit" name="cancel-aia" value="true" className="cursor-pointer text-body text-muted-foreground transition-colors hover:text-foreground">Not now</button>
          </form>
        ) : null}
      </div>
    </Shell>
  );
}
