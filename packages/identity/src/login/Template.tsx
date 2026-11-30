import { kcSanitize } from "keycloakify/lib/kcSanitize";
import type { TemplateProps } from "keycloakify/login/TemplateProps";
import { useInitialize } from "keycloakify/login/Template.useInitialize";
import { useEffect } from "react";

import { Notice, Shell, instanceName } from "./components/shell";
import type { I18n } from "./i18n";
import type { KcContext } from "./KcContext";

/**
 * The frame for a page of Keycloak's that this theme has not redrawn by hand. Keycloak's own page goes in
 * the card as it is, with our classes on its fields and buttons (`classes.ts`), so nothing a realm can
 * switch on ever falls back to Keycloak's look.
 */
export default function Template(props: TemplateProps<KcContext, I18n>) {
  const { displayInfo = false, displayMessage = true, headerNode, socialProvidersNode = null, infoNode = null, documentTitle, kcContext, i18n, doUseDefaultCss, children } = props;
  const { msg, msgStr } = i18n;
  const { auth, url, message, isAppInitiatedAction } = kcContext;

  useEffect(() => {
    document.title = documentTitle ?? msgStr("loginTitle", instanceName(kcContext));
  }, [documentTitle, kcContext, msgStr]);

  const { isReadyToRender } = useInitialize({ kcContext, doUseDefaultCss });
  if (!isReadyToRender) return null;

  // Keycloak shows who is signing in, with a way to start over, on the steps after the first.
  const attempted = auth !== undefined && auth.showUsername && !auth.showResetCredentials ? auth.attemptedUsername : null;

  return (
    <Shell
      kcContext={kcContext}
      title={headerNode}
      lead={
        attempted ? (
          <>
            {attempted}.{" "}
            <a id="reset-login" href={url.loginRestartFlowUrl} className="text-foreground underline underline-offset-2">
              {msg("restartLoginTooltip")}
            </a>
          </>
        ) : undefined
      }
      footer={displayInfo ? infoNode : undefined}
    >
      {displayMessage && message !== undefined && (message.type !== "warning" || !isAppInitiatedAction) ? (
        <Notice kind={message.type}>
          <span dangerouslySetInnerHTML={{ __html: kcSanitize(message.summary) }} />
        </Notice>
      ) : null}
      <div className="kc-plain mt-7 flex flex-col gap-4">
        {children}
        {auth !== undefined && auth.showTryAnotherWayLink ? (
          <form id="kc-select-try-another-way-form" action={url.loginAction} method="post" className="text-center">
            <input type="hidden" name="tryAnotherWay" value="on" />
            <button type="submit" id="try-another-way" className="cursor-pointer text-body text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground">
              {msg("doTryAnotherWay")}
            </button>
          </form>
        ) : null}
        {socialProvidersNode}
      </div>
    </Shell>
  );
}
