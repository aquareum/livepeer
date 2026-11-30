import { Button } from "@livepeer/ui";
import type { PageProps } from "keycloakify/login/pages/PageProps";
import { useEffect } from "react";

import { providerName } from "../components/providers";
import { Shell, instanceName } from "../components/shell";
import type { I18n } from "../i18n";
import type { KcContext } from "../KcContext";

/**
 * Someone signed in with an identity provider whose email address an account here already uses. Keycloak
 * calls this an error and offers two equal buttons. It is not an error: it is almost always the same
 * person, arriving a second way. So one clear step forward (prove the account is yours once, and the two
 * are connected), and the other way out said quietly underneath.
 */
export default function LoginIdpLinkConfirm({ kcContext }: PageProps<Extract<KcContext, { pageId: "login-idp-link-confirm.ftl" }>, I18n>) {
  const { url, idpAlias } = kcContext;
  const provider = providerName({ alias: idpAlias });
  const name = instanceName(kcContext);

  useEffect(() => {
    document.title = `Connect ${provider} · ${name}`;
  }, [provider, name]);

  return (
    <Shell
      kcContext={kcContext}
      title="You already have an account"
      lead={`Your ${provider} email address is already used by an account on ${name}. Enter that account’s password once, and ${provider} will sign you in to it from now on.`}
    >
      <form id="kc-register-form" action={url.loginAction} method="post" className="mt-7 flex flex-col gap-4">
        <Button type="submit" name="submitAction" id="linkAccount" value="linkAccount" variant="primary" size="lg" className="w-full">
          Continue
        </Button>
        <button type="submit" name="submitAction" id="updateProfile" value="updateProfile" className="mx-auto cursor-pointer text-body text-muted-foreground transition-colors hover:text-foreground">
          That isn’t my account
        </button>
      </form>
    </Shell>
  );
}
