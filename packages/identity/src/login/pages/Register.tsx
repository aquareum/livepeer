import { Button } from "@livepeer/ui";
import { kcSanitize } from "keycloakify/lib/kcSanitize";
import { getKcClsx } from "keycloakify/login/lib/kcClsx";
import type { PageProps } from "keycloakify/login/pages/PageProps";
import type { UserProfileFormFieldsProps } from "keycloakify/login/UserProfileFormFieldsProps";
import type { LazyOrNot } from "keycloakify/tools/LazyOrNot";
import { useEffect, useState, type JSX } from "react";

import { Notice, Shell, instanceName } from "../components/shell";
import type { I18n } from "../i18n";
import type { KcContext } from "../KcContext";

type RegisterProps = PageProps<Extract<KcContext, { pageId: "register.ftl" }>, I18n> & {
  UserProfileFormFields: LazyOrNot<(props: UserProfileFormFieldsProps) => JSX.Element>;
  doMakeUserConfirmPassword: boolean;
};

/**
 * A new account. The fields are whatever the realm's user profile asks for, drawn by Keycloakify with our
 * classes, so a realm that asks for less (or more) needs no change here. The button waits until what is
 * typed would be accepted.
 */
export default function Register({ kcContext, i18n, classes, UserProfileFormFields, doMakeUserConfirmPassword }: RegisterProps) {
  const { url, message, messagesPerField, termsAcceptanceRequired } = kcContext;
  const { msg, msgStr } = i18n;
  const { kcClsx } = getKcClsx({ doUseDefaultCss: false, classes });
  const [ready, setReady] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const name = instanceName(kcContext);

  useEffect(() => {
    document.title = `${msgStr("registerTitle")} · ${name}`;
  }, [msgStr, name]);

  return (
    <Shell
      kcContext={kcContext}
      title={msg("registerTitle")}
      lead={`One account for everything you make on ${name}.`}
      footer={
        <p>
          Already have an account? <a href={url.loginUrl}>{msg("backToLogin")}</a>.
        </p>
      }
    >
      {message !== undefined && messagesPerField.exists("global") ? (
        <Notice kind={message.type}>
          <span dangerouslySetInnerHTML={{ __html: kcSanitize(message.summary) }} />
        </Notice>
      ) : null}

      <form id="kc-register-form" action={url.registrationAction} method="post" className="mt-7 flex flex-col gap-4">
        <UserProfileFormFields kcContext={kcContext} i18n={i18n} kcClsx={kcClsx} onIsFormSubmittableValueChange={setReady} doMakeUserConfirmPassword={doMakeUserConfirmPassword} />

        {termsAcceptanceRequired ? (
          <label className="flex items-start gap-2 text-body text-muted-foreground">
            <input type="checkbox" id="termsAccepted" name="termsAccepted" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
            <span>{msg("acceptTerms")}</span>
          </label>
        ) : null}

        <Button type="submit" variant="primary" size="lg" disabled={!ready || (termsAcceptanceRequired && !accepted)} className="mt-1 w-full">
          {msg("doRegister")}
        </Button>
      </form>
    </Shell>
  );
}
